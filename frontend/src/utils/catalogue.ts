import type { CategoryType } from "../types/car.types";

export const CATEGORIES: readonly CategoryType[] = ["Sedan", "SUV", "Van", "Pickup", "MPV", "Luxury", "Minibus", "Bus"];
export const TRANSMISSIONS = ["Automatic", "Manual"] as const;
export const FUELS = ["Diesel", "Petrol", "Hybrid", "Electric"] as const;

/** Reads a value from the address bar and only accepts known options (anything else = no filter). */
export function pickOption<T extends string>(value: string | null, options: readonly T[]): T | "" {
  return options.find((option) => option === value) ?? "";
}

/** Today as YYYY-MM-DD in the visitor's own time zone (toISOString would shift it to UTC). */
export function todayLocal(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export interface DateRangeCheck {
  /** The visitor entered at least one date. */
  active: boolean;
  /** Safe to send to the API (both dates present and sensible). */
  valid: boolean;
  message: string | null;
}

/** Mirrors the server's rules, so visitors get a message instead of a 400. ISO dates compare as strings. */
export function checkDateRange(start: string, end: string, today: string): DateRangeCheck {
  if (!start && !end) return { active: false, valid: true, message: null };
  if (!start || !end) {
    return { active: true, valid: false, message: "Choose both a start date and an end date to check availability." };
  }
  if (end < start) return { active: true, valid: false, message: "The end date cannot be before the start date." };
  if (start < today) return { active: true, valid: false, message: "The start date cannot be in the past." };
  return { active: true, valid: true, message: null };
}
