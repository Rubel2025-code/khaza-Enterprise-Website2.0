import { CURRENCY } from "../config/currency";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: CURRENCY,
  currencyDisplay: "code",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** 3500 -> "BDT 3,500". */
export function formatMoney(amount: number): string {
  return money.format(amount).replace(/\u00a0/g, " ");
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "2027-03-05" -> "5 Mar 2027" (a calendar date: never shifted by the visitor's time zone). */
export function formatDate(isoDate: string): string {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

/** "09:30:00" -> "09:30"; null/"" -> "". */
export function formatTime(time: string | null | undefined): string {
  return time ? time.slice(0, 5) : "";
}

const deadlineFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka",
});

/** A timestamp in the business's time zone (the cancellation deadline is computed there): "5 Mar 2027, 11:00". */
export function formatDeadline(isoTimestamp: string): string {
  return deadlineFormat.format(new Date(isoTimestamp));
}

/** Any timestamp, in the business's time zone (used for "booked on", payment dates...). */
export const formatDateTime = formatDeadline;
