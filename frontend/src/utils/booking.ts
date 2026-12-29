
import type {
  Booking,
  BookingStatus,
  Payment,
  PaymentStatus,
} from "../types/api.types";
import { checkDateRange } from "./catalogue";

/** Inclusive: the 5th to the 7th is 3 rental days. */
export function rentalDays(start: string, end: string): number {
  const ms =
    Date.parse(`${end}T00:00:00Z`) -
    Date.parse(`${start}T00:00:00Z`);

  return Math.round(ms / 86_400_000) + 1;
}

/** Daily price x days, or null when the price is on request. */
export function estimateTotal(
  dailyPrice: number | null,
  days: number,
): number | null {
  return dailyPrice === null
    ? null
    : Math.round(dailyPrice * days * 100) / 100;
}

/** Adds calendar months, clamping dates at the end of shorter months. */
export function addCalendarMonths(start: string, months: number): string {
  const [year, month, day] = start.split("-").map(Number);

  const monthIndex = month - 1 + months;
  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = (monthIndex % 12) + 1;

  const lastDay = new Date(
    Date.UTC(targetYear, targetMonth, 0),
  ).getUTCDate();

  const targetDay = Math.min(day, lastDay);

  return [
    targetYear,
    String(targetMonth).padStart(2, "0"),
    String(targetDay).padStart(2, "0"),
  ].join("-");
}

export interface BookingDateCheck {
  ready: boolean;
  days: number;
  message: string | null;
}

/** Daily booking date validation. */
export function checkBookingDates(
  start: string,
  end: string,
  today: string,
  maxDays: number,
): BookingDateCheck {
  const range = checkDateRange(start, end, today);

  if (!range.active) {
    return { ready: false, days: 0, message: null };
  }

  if (!range.valid) {
    return { ready: false, days: 0, message: range.message };
  }

  const days = rentalDays(start, end);

  if (days > maxDays) {
    return {
      ready: false,
      days,
      message: `Daily bookings are limited to ${maxDays} days. Please call us for longer rentals.`,
    };
  }

  return { ready: true, days, message: null };
}

/** Monthly booking date validation, matching the backend's calendar-month limit. */
export function checkMonthlyBookingDates(
  start: string,
  end: string,
  today: string,
  maxMonths = 12,
): BookingDateCheck {
  const range = checkDateRange(start, end, today);

  if (!range.active) {
    return { ready: false, days: 0, message: null };
  }

  if (!range.valid) {
    return { ready: false, days: 0, message: range.message };
  }

  const days = rentalDays(start, end);
  const maximumEnd = addCalendarMonths(start, maxMonths);

  if (end > maximumEnd) {
    return {
      ready: false,
      days,
      message: `Monthly bookings are limited to ${maxMonths} months. Please call us for longer rentals.`,
    };
  }

  return { ready: true, days, message: null };
}

export interface MonthlyPriceEstimate {
  fullMonths: number;
  extraDays: number;
  extraDaysAmount: number | null;
  total: number | null;
}

/**
 * Estimates monthly pricing using the same calendar-month anniversaries
 * and calendar-day pro-rata calculation as the Django backend.
 *
 * The backend remains authoritative for the final booking price.
 */
export function estimateMonthlyTotal(
  monthlyRate: number | null,
  start: string,
  end: string,
): MonthlyPriceEstimate {
  const days = rentalDays(start, end);

  let fullMonths = 0;

  while (fullMonths < 12) {
    const nextAnniversary = addCalendarMonths(start, fullMonths + 1);

    if (nextAnniversary <= end) {
      fullMonths += 1;
    } else {
      break;
    }
  }

  if (monthlyRate === null) {
    const anniversary = addCalendarMonths(start, fullMonths);

    const extraDays = fullMonths
      ? Math.max(
          0,
          Math.round(
            (Date.parse(`${end}T00:00:00Z`) -
              Date.parse(`${anniversary}T00:00:00Z`)) /
              86_400_000,
          ),
        )
      : days;

    return {
      fullMonths,
      extraDays,
      extraDaysAmount: null,
      total: null,
    };
  }

  const anniversary = addCalendarMonths(start, fullMonths);

  // The backend starts extra-day pricing one day after the last
  // completed-month anniversary.
  const extraStart = fullMonths
    ? addDays(anniversary, 1)
    : start;

  let extraAmount = 0;
  let cursor = extraStart;

  while (cursor <= end) {
    const [year, month] = cursor.split("-").map(Number);

    const daysInMonth = new Date(
      Date.UTC(year, month, 0),
    ).getUTCDate();

    const lastOfMonth = [
      year,
      String(month).padStart(2, "0"),
      String(daysInMonth).padStart(2, "0"),
    ].join("-");

    const segmentEnd = end < lastOfMonth ? end : lastOfMonth;
    const segmentDays = rentalDays(cursor, segmentEnd);

    extraAmount +=
      (monthlyRate * segmentDays) / daysInMonth;

    cursor = addDays(segmentEnd, 1);
  }

  extraAmount = Math.round(extraAmount * 100) / 100;

  const total =
    Math.round((monthlyRate * fullMonths + extraAmount) * 100) /
    100;

  const extraDays = extraStart <= end
    ? rentalDays(extraStart, end)
    : 0;

  return {
    fullMonths,
    extraDays,
    extraDaysAmount: extraAmount,
    total,
  };
}

/** Adds whole calendar days to a YYYY-MM-DD date without local timezone effects. */
function addDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

/** The details the home page sends along to the booking page. */
const CARRIED_PARAMS = [
  "pickup",
  "dropoff",
  "pickup_time",
  "dropoff_time",
  "start_date",
  "end_date",
] as const;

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

export const BOOKING_STATUS: Record<
  BookingStatus,
  { label: string; tone: Tone; help: string }
> = {
  pending: {
    label: "Pending",
    tone: "amber",
    help: "We have your request and will confirm it shortly.",
  },
  confirmed: {
    label: "Confirmed",
    tone: "green",
    help: "Your booking is confirmed.",
  },
  completed: {
    label: "Completed",
    tone: "blue",
    help: "This rental is complete. Thank you for choosing Khaza Enterprise.",
  },
  cancelled: {
    label: "Cancelled",
    tone: "gray",
    help: "This booking was cancelled.",
  },
  rejected: {
    label: "Not accepted",
    tone: "red",
    help: "We couldn't accept this booking. Please call us to find another option.",
  },
};

export const PAYMENT_STATUS: Record<
  PaymentStatus,
  { label: string; tone: Tone }
> = {
  unpaid: { label: "Unpaid", tone: "amber" },
  pending_verification: {
    label: "Verifying payment",
    tone: "blue",
  },
  paid: { label: "Paid", tone: "green" },
  rejected: { label: "Payment rejected", tone: "red" },
  refunded: { label: "Refunded", tone: "gray" },
};

/** Whether the payment form should be offered. */
export function canSubmitPayment(
  booking: Booking,
  latest: Payment | undefined,
): boolean {
  if (
    booking.status !== "pending" &&
    booking.status !== "confirmed"
  ) {
    return false;
  }

  return (
    !latest ||
    latest.status === "unpaid" ||
    latest.status === "rejected" ||
    latest.status === "refunded"
  );
}
