import { describe, expect, it } from "vitest";
import { ApiError, createApiClient } from "./apiClient";

const BASE = "https://api.test/api";

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface Call {
  url: string;
  init: RequestInit;
  headers: Record<string, string>;
}
type Handler = (call: Call) => Response | Promise<Response>;

/** An API client wired to a fake server that records every request. */
function setup(handler: Handler, options: { timeoutMs?: number } = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = { url: String(input), init: init ?? {}, headers: (init?.headers ?? {}) as Record<string, string> };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  const api = createApiClient({ baseUrl: BASE, fetchImpl, timeoutMs: options.timeoutMs ?? 150 });
  return { api, calls };
}

async function failure(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the request to fail");
}

const path = (call: Call) => call.url.replace(BASE, "");

describe("requests", () => {
  it("builds URLs, skipping empty query values and repeating arrays", async () => {
    const { api, calls } = setup(() => json(200, {}));
    await api.get("/vehicles/", { category: ["Sedan", "SUV"], search: "", page: 2, x: undefined, y: null, z: false });
    expect(calls[0].url).toBe(`${BASE}/vehicles/?category=Sedan&category=SUV&page=2&z=false`);
    await api.get("vehicles/");
    expect(calls[1].url).toBe(`${BASE}/vehicles/`);
  });

  it("sends JSON, adds the bearer token only when set, and uses cookies only on /auth/", async () => {
    const { api, calls } = setup(() => json(200, {}));
    await api.post("/bookings/", { a: 1 });
    expect(calls[0].init.body).toBe('{"a":1}');
    expect(calls[0].headers["Content-Type"]).toBe("application/json");
    expect(calls[0].headers.Authorization).toBeUndefined();
    expect(calls[0].init.credentials).toBe("same-origin");

    api.setAccessToken("tok");
    await api.get("/auth/me/");
    expect(calls[1].headers.Authorization).toBe("Bearer tok");
    expect(calls[1].init.credentials).toBe("include");

    await api.get("/vehicles/", undefined, { auth: false });
    expect(calls[2].headers.Authorization).toBeUndefined();
  });

  it("sends FormData untouched, without a JSON content type", async () => {
    const { api, calls } = setup(() => json(201, {}));
    const form = new FormData();
    form.append("image", new Blob(["x"]), "a.png");
    await api.post("/admin/vehicles/1/images/", form);
    expect(calls[0].init.body).toBe(form);
    expect(calls[0].headers["Content-Type"]).toBeUndefined();
  });

  it("resolves a 204 to undefined", async () => {
    const { api } = setup(() => new Response(null, { status: 204 }));
    expect(await api.delete("/admin/faqs/1/")).toBeUndefined();
  });
});

describe("errors", () => {
  it("turns DRF error bodies into readable messages and flattened field errors", async () => {
    let reply: Response = json(401, { detail: "Invalid email or password." });
    const { api } = setup(() => reply);

    let error = (await failure(api.post("/auth/login/", {}, { auth: false }))) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect([error.status, error.message, error.kind]).toEqual([401, "Invalid email or password.", "http"]);

    reply = json(400, { email: ["Already exists."], password: ["Too common.", "Too short."], profile: { city: ["Bad city."] } });
    error = (await failure(api.post("/x/", {}, { auth: false }))) as ApiError;
    expect(error.fieldErrors).toEqual({
      email: ["Already exists."],
      password: ["Too common.", "Too short."],
      "profile.city": ["Bad city."],
    });
    expect(error.message).toBe("Already exists.");

    reply = json(429, { detail: "Request was throttled. Expected available in 3000 seconds." });
    error = (await failure(api.post("/x/", {}, { auth: false }))) as ApiError;
    expect(error.message).toBe("Too many attempts. Please wait a moment and try again.");

    reply = new Response("<html>Bad gateway</html>", { status: 502 });
    error = (await failure(api.get("/x/", undefined, { auth: false }))) as ApiError;
    expect(error.status).toBe(502);
    expect(error.message).toMatch(/on our side/);
    expect(error.fieldErrors).toEqual({});

    reply = json(403, {});
    error = (await failure(api.get("/x/", undefined, { auth: false }))) as ApiError;
    expect(error.message).toBe("You don't have permission to do that.");
  });

  it("reports an unreachable server as a network error", async () => {
    const { api } = setup(() => {
      throw new TypeError("Failed to fetch");
    });
    const error = (await failure(api.get("/x/", undefined, { auth: false }))) as ApiError;
    expect([error.kind, error.status]).toEqual(["network", 0]);
    expect(error.message).toMatch(/Cannot reach the server/);
  });

  it("reports a slow server as a timeout", async () => {
    const { api } = setup(
      ({ init }) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
        ),
      { timeoutMs: 30 },
    );
    const error = (await failure(api.get("/x/", undefined, { auth: false }))) as ApiError;
    expect(error.kind).toBe("timeout");
  });

  it("lets a deliberate cancellation through as an AbortError, not an ApiError", async () => {
    const { api } = setup(
      ({ init }) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
        ),
      { timeoutMs: 5000 },
    );
    const controller = new AbortController();
    const pending = api.get("/x/", undefined, { auth: false, signal: controller.signal });
    controller.abort();
    const error = (await failure(pending)) as Error;
    expect(error).not.toBeInstanceOf(ApiError);
    expect(error.name).toBe("AbortError");
  });
});

describe("session refresh", () => {
  it("refreshes once on a 401 and retries with the new token", async () => {
    const { api, calls } = setup(({ url, headers }) => {
      if (url.endsWith("/auth/refresh/")) return json(200, { access: "new-token" });
      return headers.Authorization === "Bearer new-token" ? json(200, { id: 1 }) : json(401, { detail: "expired" });
    });
    api.setAccessToken("old-token");
    expect(await api.get("/auth/me/")).toEqual({ id: 1 });
    expect(calls.map(path)).toEqual(["/auth/me/", "/auth/refresh/", "/auth/me/"]);
    expect(api.getAccessToken()).toBe("new-token");
    const refreshCall = calls[1];
    expect(refreshCall.headers["X-Requested-With"]).toBe("XMLHttpRequest");
    expect(refreshCall.init.credentials).toBe("include");
    expect(refreshCall.headers.Authorization).toBeUndefined();
  });

  it("shares ONE refresh request between concurrent 401s", async () => {
    let refreshes = 0;
    const { api } = setup(async ({ url, headers }) => {
      if (url.endsWith("/auth/refresh/")) {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return json(200, { access: "fresh" });
      }
      return headers.Authorization === "Bearer fresh" ? json(200, { ok: 1 }) : json(401, {});
    });
    api.setAccessToken("stale");
    const results = await Promise.all([api.get("/a/"), api.get("/b/"), api.get("/c/")]);
    expect(refreshes).toBe(1);
    expect(results).toEqual([{ ok: 1 }, { ok: 1 }, { ok: 1 }]);

    api.setAccessToken("stale"); // a later expiry may refresh again
    await api.get("/d/");
    expect(refreshes).toBe(2);
  });

  it("treats a failed refresh as a lost session: clears the token, notifies once, does not retry", async () => {
    const { api, calls } = setup(({ url }) =>
      url.endsWith("/auth/refresh/") ? json(401, { detail: "expired" }) : json(401, { detail: "Not authenticated." }),
    );
    let lost = 0;
    api.onAuthLost(() => {
      lost += 1;
    });
    api.setAccessToken("stale");
    const error = (await failure(api.get("/auth/me/"))) as ApiError;
    expect(error.status).toBe(401);
    expect(lost).toBe(1);
    expect(api.getAccessToken()).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("counts a freshly refreshed token that is still refused as a lost session", async () => {
    const { api } = setup(({ url }) => (url.endsWith("/auth/refresh/") ? json(200, { access: "t" }) : json(401, {})));
    let lost = 0;
    api.onAuthLost(() => {
      lost += 1;
    });
    await failure(api.get("/auth/me/"));
    expect(lost).toBe(1);
  });

  it("never refreshes for auth:false requests (a wrong password is just a 401)", async () => {
    const { api, calls } = setup(() => json(401, { detail: "Invalid email or password." }));
    let lost = 0;
    api.onAuthLost(() => {
      lost += 1;
    });
    const error = (await failure(api.post("/auth/login/", {}, { auth: false }))) as ApiError;
    expect(error.status).toBe(401);
    expect(calls).toHaveLength(1);
    expect(lost).toBe(0);
  });

  it("refresh() returns a token on success and null on refusal, garbage or network failure", async () => {
    let reply: Response | Error = json(200, { access: "abc" });
    const { api } = setup(() => {
      if (reply instanceof Error) throw reply;
      return reply;
    });
    expect(await api.refresh()).toBe("abc");
    expect(api.getAccessToken()).toBe("abc");
    reply = json(401, {});
    expect(await api.refresh()).toBeNull();
    reply = json(200, { nope: 1 });
    expect(await api.refresh()).toBeNull();
    reply = new Response("not json", { status: 200 });
    expect(await api.refresh()).toBeNull();
    reply = new TypeError("Failed to fetch");
    expect(await api.refresh()).toBeNull();
  });

  it("leaves the session alone for non-401 errors such as 403", async () => {
    const { api, calls } = setup(() => json(403, { detail: "Administrator access required." }));
    let lost = 0;
    api.onAuthLost(() => {
      lost += 1;
    });
    api.setAccessToken("good");
    const error = (await failure(api.get("/admin/dashboard/"))) as ApiError;
    expect(error.status).toBe(403);
    expect(lost).toBe(0);
    expect(api.getAccessToken()).toBe("good");
    expect(calls).toHaveLength(1);
  });
});
