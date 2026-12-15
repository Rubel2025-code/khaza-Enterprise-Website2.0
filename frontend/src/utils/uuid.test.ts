import { afterEach, describe, expect, it, vi } from "vitest";
import { newClientToken } from "./uuid";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

describe("newClientToken", () => {
  it("returns unique, well-formed UUIDs", () => {
    const a = newClientToken();
    expect(a).toMatch(V4);
    expect(newClientToken()).not.toBe(a);
  });
  it("still works without crypto.randomUUID, and without any crypto at all", () => {
    vi.stubGlobal("crypto", { getRandomValues: (bytes: Uint8Array) => bytes.map((_, i) => (i * 37) % 256) });
    expect(newClientToken()).toMatch(V4);
    vi.stubGlobal("crypto", undefined);
    expect(newClientToken()).toMatch(V4);
  });
});
