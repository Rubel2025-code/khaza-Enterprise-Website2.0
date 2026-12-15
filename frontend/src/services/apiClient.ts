// Framework-free HTTP client for the Django API. No React, no environment access: the address and
// fetch implementation are passed in, which is what makes it testable.
//
// Session model (matches backend/docs/api-auth.md):
//  - the short-lived ACCESS token lives only in memory (never localStorage), sent as a Bearer header;
//  - the REFRESH token is an httpOnly cookie that scripts cannot read; /auth/refresh/ rotates it.
// A 401 on an authenticated call triggers ONE refresh and ONE retry. Concurrent 401s share a single
// refresh request, because rotating the cookie twice at once would invalidate the session.

export type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue | QueryValue[]>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON, or as multipart when it is a FormData. */
  body?: unknown;
  query?: QueryParams;
  /** Send the access token and refresh+retry once on a 401. Default true. */
  auth?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export type ApiErrorKind = "http" | "network" | "timeout";

export class ApiError extends Error {
  readonly status: number;
  readonly kind: ApiErrorKind;
  /** DRF field errors flattened to "field" or "parent.field" -> messages. API-level text is under "detail". */
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, status: number, kind: ApiErrorKind = "http", fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.kind = kind;
    this.fieldErrors = fieldErrors;
  }
}

export interface ApiClientOptions {
  /** e.g. https://api.khazaenterprise.com/api (no trailing slash) */
  baseUrl: string;
  fetchImpl?: typeof fetch;
  /** Free-tier servers can take ~50 s to wake up, so the default is generous. */
  timeoutMs?: number;
}

function flattenErrors(value: unknown, prefix: string, out: Record<string, string[]>): void {
  if (typeof value === "string") {
    (out[prefix || "detail"] ??= []).push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) flattenErrors(item, prefix, out);
  } else if (value !== null && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      flattenErrors(inner, prefix ? `${prefix}.${key}` : key, out);
    }
  }
}

function defaultMessage(status: number): string {
  if (status === 401) return "Please sign in to continue.";
  if (status === 403) return "You don't have permission to do that.";
  if (status === 404) return "We couldn't find what you were looking for.";
  if (status === 409) return "That conflicts with an existing record.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (status >= 500) return "Something went wrong on our side. Please try again shortly.";
  return "Something went wrong. Please try again.";
}

function toApiError(status: number, body: unknown): ApiError {
  const fieldErrors: Record<string, string[]> = {};
  if (body !== null && typeof body === "object") flattenErrors(body, "", fieldErrors);
  const first = fieldErrors.detail?.[0] ?? Object.values(fieldErrors)[0]?.[0];
  // Server wording is shown for client errors; throttling and server faults get friendly text instead.
  const message = !first || status === 429 || status >= 500 ? defaultMessage(status) : first;
  return new ApiError(message, status, "http", fieldErrors);
}

async function readBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text; // e.g. an HTML error page from a proxy
  }
}

export function createApiClient({ baseUrl, fetchImpl, timeoutMs = 60_000 }: ApiClientOptions) {
  let accessToken: string | null = null;
  let authLostHandler: (() => void) | null = null;
  let refreshing: Promise<string | null> | null = null;

  function buildUrl(path: string, query?: QueryParams): string {
    const url = `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
    if (!query) return url;
    const params = new URLSearchParams();
    for (const [key, raw] of Object.entries(query)) {
      for (const value of Array.isArray(raw) ? raw : [raw]) {
        if (value !== null && value !== undefined && value !== "") params.append(key, String(value));
      }
    }
    const qs = params.toString();
    return qs ? `${url}?${qs}` : url;
  }

  async function send(path: string, options: RequestOptions, token: string | null): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onCallerAbort = () => controller.abort();
    options.signal?.addEventListener("abort", onCallerAbort);
    if (options.signal?.aborted) controller.abort();

    const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
    let body: BodyInit | undefined;
    if (options.body instanceof FormData) {
      body = options.body; // the browser sets the multipart boundary itself
    } else if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }
    if (token && options.auth !== false) headers.Authorization = `Bearer ${token}`;

    try {
      return await (fetchImpl ?? globalThis.fetch)(buildUrl(path, options.query), {
        method: options.method ?? "GET",
        headers,
        body,
        signal: controller.signal,
        // Only the /auth/ endpoints use the refresh cookie; everything else stays cookie-free.
        credentials: path.startsWith("/auth/") ? "include" : "same-origin",
      });
    } catch (error) {
      if (timedOut) throw new ApiError("The server took too long to respond. Please try again.", 0, "timeout");
      if (options.signal?.aborted) throw error; // the caller cancelled on purpose: not an API failure
      throw new ApiError("Cannot reach the server. Check your internet connection and try again.", 0, "network");
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onCallerAbort);
    }
  }

  async function performRefresh(): Promise<string | null> {
    try {
      const response = await send(
        "/auth/refresh/",
        { method: "POST", body: {}, auth: false, headers: { "X-Requested-With": "XMLHttpRequest" } },
        null,
      );
      if (!response.ok) return null;
      const data = (await readBody(response)) as { access?: unknown } | undefined;
      if (typeof data?.access !== "string") return null;
      accessToken = data.access;
      return accessToken;
    } catch {
      return null; // unreachable server or timeout: treat as "no session" rather than crashing
    }
  }

  /** Exchange the refresh cookie for a new access token. Concurrent callers share one request. */
  function refresh(): Promise<string | null> {
    refreshing ??= performRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  function sessionLost(): void {
    accessToken = null;
    authLostHandler?.();
  }

  async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
    let response = await send(path, options, accessToken);

    if (response.status === 401 && options.auth !== false) {
      const fresh = await refresh();
      if (fresh) {
        response = await send(path, options, fresh);
        if (response.status === 401) sessionLost(); // a brand-new token was refused: the session is broken
      } else {
        sessionLost();
      }
    }

    const body = await readBody(response);
    if (!response.ok) throw toApiError(response.status, body);
    return body as T;
  }

  return {
    request,
    get: <T = unknown>(path: string, query?: QueryParams, options: RequestOptions = {}) =>
      request<T>(path, { ...options, method: "GET", query }),
    post: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
      request<T>(path, { ...options, method: "POST", body }),
    patch: <T = unknown>(path: string, body?: unknown, options: RequestOptions = {}) =>
      request<T>(path, { ...options, method: "PATCH", body }),
    delete: <T = unknown>(path: string, options: RequestOptions = {}) => request<T>(path, { ...options, method: "DELETE" }),
    refresh,
    setAccessToken(token: string | null): void {
      accessToken = token;
    },
    getAccessToken: (): string | null => accessToken,
    /** Called when the session cannot be recovered (refresh failed): the UI should show logged-out. */
    onAuthLost(handler: (() => void) | null): void {
      authLostHandler = handler;
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
