import type { Booking, BookingStatus, Payment, PaymentStatus } from "../types/api.types";
import { checkDateRange } from "./catalogue";

/** Inclusive: the 5th to the 7th is 3 rental days (the server counts the same way). */
export function rentalDays(start: string, end: string): number {
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Daily price x days, or null when the price is "on request". */
export function estimateTotal(dailyPrice: number | null, days: number): number | null {
  return dailyPrice === null ? null : Math.round(dailyPrice * days * 100) / 100;
}

export interface BookingDateCheck {
  /** Both dates entered and acceptable: safe to ask the server about availability. */
  ready: boolean;
  days: number;
  message: string | null;
}

/** The server's date rules (not in the past, end not before start, longest rental), as a friendly message. */
export function checkBookingDates(start: string, end: string, today: string, maxDays: number): BookingDateCheck {
  const range = checkDateRange(start, end, today);
  if (!range.active) return { ready: false, days: 0, message: null };
  if (!range.valid) return { ready: false, days: 0, message: range.message };
  const days = rentalDays(start, end);
  if (days > maxDays) {
    return { ready: false, days, message: `Online bookings are limited to ${maxDays} days. Please call us for longer rentals.` };
  }
  return { ready: true, days, message: null };
}

/** The details the home page sends along (pick-up place, dates, times): carried through to the booking page. */
const CARRIED_PARAMS = ["pickup", "dropoff", "pickup_time", "dropoff_time", "start_date", "end_date"] as const;

export function bookingSearchParams(search: string): string {
  const source = new URLSearchParams(search);
  const carried = new URLSearchParams();
  for (const key of CARRIED_PARAMS) {
    const value = source.get(key);
    if (value) carried.set(key, value);
  }
  const text = carried.toString();
  return text ? `?${text}` : "";
}

type Tone = "amber" | "green" | "blue" | "gray" | "red";

export const TONE_CLASSES: Record<Tone, string> = {
  amber: "bg-amber-100 text-amber-800",
  green: "bg-green-100 text-green-800",
  blue: "bg-blue-100 text-blue-800",
  gray: "bg-gray-200 text-gray-700",
  red: "bg-red-100 text-red-700",
};

export const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: Tone; help: string }> = {
  pending: { label: "Pending", tone: "amber", help: "We have your request and will confirm it shortly." },
  confirmed: { label: "Confirmed", tone: "green", help: "Your booking is confirmed." },
  completed: { label: "Completed", tone: "blue", help: "This rental is complete. Thank you for choosing Khaza Enterprise." },
  cancelled: { label: "Cancelled", tone: "gray", help: "This booking was cancelled." },
  rejected: { label: "Not accepted", tone: "red", help: "We couldn't accept this booking. Please call us to find another option." },
};

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  unpaid: { label: "Unpaid", tone: "amber" },
  pending_verification: { label: "Verifying payment", tone: "blue" },
  paid: { label: "Paid", tone: "green" },
  rejected: { label: "Payment rejected", tone: "red" },
  refunded: { label: "Refunded", tone: "gray" },
};

/** Whether the payment form should be offered: payable booking, and nothing already waiting or settled. */
export function canSubmitPayment(booking: Booking, latest: Payment | undefined): boolean {
  if (booking.status !== "pending" && booking.status !== "confirmed") return false;
  return !latest || latest.status === "unpaid" || latest.status === "rejected" || latest.status === "refunded";
}
