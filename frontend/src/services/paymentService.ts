import type { Payment, PaymentMethod, SubmitPaymentPayload } from "../types/api.types";
import { api } from "./api";

/** Active methods with the instructions the administrator configured (public). */
export function listPaymentMethods(signal?: AbortSignal): Promise<PaymentMethod[]> {
  return api.get<PaymentMethod[]>("/payment-methods/", undefined, { auth: false, signal });
}

/** Payment history of one of my bookings, newest first. */
export function listBookingPayments(reference: string, signal?: AbortSignal): Promise<Payment[]> {
  return api.get<Payment[]>(`/bookings/${encodeURIComponent(reference)}/payments/`, undefined, { signal });
}

/** Choose cash, or submit a transaction ID for a manual method. Nothing is verified automatically. */
export function submitPayment(reference: string, payload: SubmitPaymentPayload): Promise<Payment> {
  return api.post<Payment>(`/bookings/${encodeURIComponent(reference)}/payments/`, payload);
}
