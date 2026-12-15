import type { Booking, CreateBookingPayload, Paginated } from "../types/api.types";
import { api } from "./api";

export function createBooking(payload: CreateBookingPayload): Promise<Booking> {
  return api.post<Booking>("/bookings/", payload);
}

export interface ListBookingsParams {
  status?: string[];
  page?: number;
  pageSize?: number;
}

/** The signed-in customer's own bookings, newest first. */
export function listBookings({ status, page, pageSize }: ListBookingsParams = {}, signal?: AbortSignal): Promise<Paginated<Booking>> {
  return api.get<Paginated<Booking>>("/bookings/", { status, page, page_size: pageSize }, { signal });
}

export function getBooking(reference: string, signal?: AbortSignal): Promise<Booking> {
  return api.get<Booking>(`/bookings/${encodeURIComponent(reference)}/`, undefined, { signal });
}

export function cancelBooking(reference: string, reason: string): Promise<Booking> {
  return api.post<Booking>(`/bookings/${encodeURIComponent(reference)}/cancel/`, { reason });
}
