// Validation of the API address. Pure (no import.meta), so both the app and vite.config.ts use it.

export interface ApiBaseUrlResult {
  /** Normalised address without a trailing slash, or "" when invalid. */
  baseUrl: string;
  /** Human-readable problem, or null when the address is usable. */
  error: string | null;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "::1"]);

export function resolveApiBaseUrl(raw: string | undefined, isProduction: boolean): ApiBaseUrlResult {
  const value = (raw ?? "").trim();
  if (!value) {
    return {
      baseUrl: "",
      error: "VITE_API_BASE_URL is not set. Set it to the API address, e.g. https://api.khazaenterprise.com/api",
    };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { baseUrl: "", error: `VITE_API_BASE_URL is not a valid URL: "${value}"` };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { baseUrl: "", error: `VITE_API_BASE_URL must start with http:// or https:// (got "${value}")` };
  }

  if (isProduction) {
    if (url.protocol !== "https:") {
      return { baseUrl: "", error: `A production build must use an https:// API address (got "${value}")` };
    }
    if (LOCAL_HOSTS.has(url.hostname)) {
      return { baseUrl: "", error: `A production build must not point at localhost (got "${value}")` };
    }
  }

  return { baseUrl: value.replace(/\/+$/, ""), error: null };
}
