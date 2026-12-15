import type { BookingStatus, PaymentStatus } from "../types/api.types";
import { BOOKING_STATUS, PAYMENT_STATUS, TONE_CLASSES } from "../utils/booking";

const BASE = "inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide";

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const meta = BOOKING_STATUS[status] ?? { label: status, tone: "gray" as const }; // tolerate a status added later
  return <span className={`${BASE} ${TONE_CLASSES[meta.tone]}`}>{meta.label}</span>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS[status] ?? { label: status, tone: "gray" as const };
  return <span className={`${BASE} ${TONE_CLASSES[meta.tone]}`}>{meta.label}</span>;
}
