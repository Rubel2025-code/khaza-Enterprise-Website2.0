import type { Availability, Paginated, Vehicle, VehicleDetail } from "../types/api.types";
import { api } from "./api";

export type VehicleFilters = {
  category?: string;
  search?: string;
  transmission?: string;
  fuel_type?: string;
  is_featured?: boolean;
  /** Both together (YYYY-MM-DD): only vehicles free for the whole range. */
  start_date?: string;
  end_date?: string;
};

/** The fleet is small, so one page of 100 is the whole fleet (the API caps page_size at 100). */
export function listVehicles(filters: VehicleFilters = {}, signal?: AbortSignal): Promise<Paginated<Vehicle>> {
  return api.get<Paginated<Vehicle>>("/vehicles/", { ...filters, page_size: 100 }, { auth: false, signal });
}

export function getVehicle(slug: string, signal?: AbortSignal): Promise<VehicleDetail> {
  return api.get<VehicleDetail>(`/vehicles/${encodeURIComponent(slug)}/`, undefined, { auth: false, signal });
}

/** Confirmed booked ranges (no customer data) and, when both dates are given, whether that range is free. */
export function getAvailability(slug: string, startDate?: string, endDate?: string, signal?: AbortSignal): Promise<Availability> {
  return api.get<Availability>(
    `/vehicles/${encodeURIComponent(slug)}/availability/`,
    { start_date: startDate, end_date: endDate },
    { auth: false, signal },
  );
}
