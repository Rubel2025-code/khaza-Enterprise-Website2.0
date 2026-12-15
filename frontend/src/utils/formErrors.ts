import { ApiError } from "../services/apiClient";

const GENERIC = "Something went wrong. Please try again.";

/** Server field errors -> { field: first message }. `rename` maps API names to form names. */
export function firstFieldErrors(error: unknown, rename: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(error instanceof ApiError)) return out;
  for (const [key, messages] of Object.entries(error.fieldErrors)) {
    if (key !== "detail" && messages.length > 0) out[rename[key] ?? key] = messages[0];
  }
  return out;
}

/**
 * Everything worth telling the user about a failed request, one line each:
 * "Label: message" for field errors, plain text for API-level errors (login failed, network down...).
 */
export function errorMessages(error: unknown, labels: Record<string, string> = {}): string[] {
  if (!(error instanceof ApiError)) return [GENERIC];
  const lines: string[] = [];
  for (const [key, messages] of Object.entries(error.fieldErrors)) {
    for (const message of messages) {
      lines.push(key === "detail" ? message : `${labels[key] ?? key.replace(/[._]/g, " ")}: ${message}`);
    }
  }
  if (lines.length === 0 || error.status === 429 || error.status >= 500) return [error.message];
  return lines;
}

/** A single friendly sentence for whatever was thrown (used by "Try again" views). */
export function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : GENERIC;
}
