import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl } from "./apiBaseUrl";

describe("resolveApiBaseUrl", () => {
  it("reports a missing, blank, malformed or non-http address", () => {
    for (const raw of [undefined, "", "   ", "not a url", "ftp://example.com", "javascript:alert(1)"]) {
      const result = resolveApiBaseUrl(raw, false);
      expect(result.baseUrl).toBe("");
      expect(result.error).toBeTruthy();
    }
  });

  it("allows http and localhost in development and strips trailing slashes", () => {
    expect(resolveApiBaseUrl("http://localhost:8000/api/", false)).toEqual({ baseUrl: "http://localhost:8000/api", error: null });
    expect(resolveApiBaseUrl("  http://localhost:8000/api///  ", false).baseUrl).toBe("http://localhost:8000/api");
  });

  it("requires https in production", () => {
    expect(resolveApiBaseUrl("http://api.khazaenterprise.com/api", true).error).toBeTruthy();
    expect(resolveApiBaseUrl("https://api.khazaenterprise.com/api/", true)).toEqual({
      baseUrl: "https://api.khazaenterprise.com/api",
      error: null,
    });
  });

  it("refuses to point a production build at localhost", () => {
    for (const host of ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]) {
      expect(resolveApiBaseUrl(`https://${host}:8000/api`, true).error).toBeTruthy();
    }
  });
});
