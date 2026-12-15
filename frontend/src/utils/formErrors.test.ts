import { describe, expect, it } from "vitest";
import { ApiError } from "../services/apiClient";
import { errorMessages, firstFieldErrors } from "./formErrors";

describe("errorMessages", () => {
  it("labels field errors and passes API-level messages through", () => {
    const fields = new ApiError("x", 400, "http", { email: ["Taken."], "profile.city": ["Bad."] });
    expect(errorMessages(fields, { email: "Email" })).toEqual(["Email: Taken.", "profile city: Bad."]);
    expect(errorMessages(new ApiError("Invalid email or password.", 401, "http", { detail: ["Invalid email or password."] }))).toEqual([
      "Invalid email or password.",
    ]);
  });

  it("uses the friendly message for network faults, throttling and server errors", () => {
    expect(errorMessages(new ApiError("Cannot reach the server.", 0, "network"))).toEqual(["Cannot reach the server."]);
    expect(errorMessages(new ApiError("Too many attempts.", 429, "http", { detail: ["Request was throttled. Expected available in 3000 seconds."] }))).toEqual([
      "Too many attempts.",
    ]);
  });

  it("falls back to a generic message for unknown errors", () => {
    expect(errorMessages(new Error("boom"))).toEqual(["Something went wrong. Please try again."]);
  });
});

describe("firstFieldErrors", () => {
  it("returns the first message per field, skipping detail, with optional renaming", () => {
    const error = new ApiError("x", 400, "http", { full_name: ["A", "B"], detail: ["ignored"] });
    expect(firstFieldErrors(error, { full_name: "fullName" })).toEqual({ fullName: "A" });
    expect(firstFieldErrors(new Error("nope"))).toEqual({});
  });
});
