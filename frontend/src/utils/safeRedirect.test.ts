import { describe, expect, it } from "vitest";
import { safeRedirect } from "./safeRedirect";

describe("safeRedirect", () => {
  it("keeps same-site paths", () => {
    expect(safeRedirect("/account")).toBe("/account");
    expect(safeRedirect("/account?tab=bookings#x")).toBe("/account?tab=bookings#x");
  });

  it("rejects anything that could leave the site or is not a path", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", undefined, null, 42, "/a\nb", "account"]) {
      expect(safeRedirect(bad)).toBe("/");
    }
  });

  it("never loops back to the auth pages and honours the fallback", () => {
    expect(safeRedirect("/login")).toBe("/");
    expect(safeRedirect("/register?x=1")).toBe("/");
    expect(safeRedirect("//evil", "/admin")).toBe("/admin");
  });
});
