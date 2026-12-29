// Shapes returned by the Django API (see backend/docs/*.md). Field names stay snake_case, as sent.
import type { CategoryType, FuelType, TransmissionType } from "./car.types";

export type UserRole = "admin" | "customer";

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  created_at: string;
}

export interface CustomerProfile {
  address: string;
  city: string;
  driving_license_number: string;
}

/** GET /auth/me/. `profile` is null for administrators. */
export interface Me extends User {
  profile?: CustomerProfile | null;
}

export interface AuthResponse {
  access: string;
  user: User;
}

export interface RegisterPayload {
  email: string;
  full_name: string;
  phone: string;
  password: string;
  password_confirm: string;
  accepted_terms: boolean;
}

export interface UpdateMePayload {
  full_name?: string;
  phone?: string;
  profile?: Partial<CustomerProfile>;
}

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/** GET /admin/dashboard/ (subset used by the admin home page). */
export interface DashboardOverview {
  vehicles: { total: number; available: number; unavailable: number; archived: number };
  customers: { total: number; active: number; new_this_month: number };
  bookings: { total: number; pending: number; confirmed: number; upcoming: number; active_now: number };
  payments: { total: number; pending_verification: number; paid: number; needs_refund: number };
  revenue: { total: number; this_month: number; refunded_total: number };
  inquiries: { total: number; new: number };
}

// ---- public site data (backend/docs/api-vehicles.md, api-contact-faq.md) ----

export interface VehicleImage {
  id: number;
  /** Absolute URL of the photo. */
  image: string;
  alt_text: string;
  is_primary: boolean;
  sort_order: number;
}

/** Item of GET /vehicles/. `daily_price` null means "price on request". `images[0]` is the primary photo. */
export interface Vehicle {
  id: number;
  slug: string;
  name: string;
  brand: string;
  model: string;
  group: string;
  year: number | null;
  category: CategoryType;
  transmission: TransmissionType;
  fuel_type: FuelType;
  seating_capacity: number;
  doors: number | null;
  daily_price: number | null;
  monthly_price: number | null;
  is_available: boolean;
  is_featured: boolean;
  images: VehicleImage[];
}

/** GET /vehicles/<slug>/ adds the long text. */
export interface VehicleDetail extends Vehicle {
  description: string;
  features: string[];
}

export interface Faq {
  id: number;
  question: string;
  answer: string;
}

/** POST /contact/. `website` is the hidden honeypot field: always empty for real visitors. */
export interface ContactPayload {
  name: string;
  phone: string;
  email?: string;
  message: string;
  website?: string;
}

// ---- customer area: bookings, payments, policies (backend/docs/api-bookings.md, api-payments.md) ----

export type BookingStatus = "pending" | "confirmed" | "cancelled" | "completed" | "rejected";
export type PaymentStatus = "unpaid" | "pending_verification" | "paid" | "rejected" | "refunded";
export type BookingType = "daily" | "monthly";

export interface BookingVehicle {
  id: number;
  slug: string;
  name: string;
  category: string;
  primary_image: string | null;
}

export interface Booking {
  /** Public identifier used in every URL, e.g. KE-7H2QXM4P. */
  reference: string;
  status: BookingStatus;
  vehicle: BookingVehicle;
  start_date: string;
  end_date: string;
  rental_days: number;
  booking_type: BookingType;
  monthly_rate: number | null;
  full_months: number;
  extra_days: number;
  extra_days_amount: number | null;
  daily_rate: number | null;
  /** null = price on request. */
  total_amount: number | null;
  pickup_location: string;
  dropoff_location: string;
  /** "HH:MM:SS" or null. */
  pickup_time: string | null;
  dropoff_time: string | null;
  notes: string;
  /** Status of the newest payment, or "unpaid" when there is none yet. */
  payment_status: PaymentStatus;
  can_cancel: boolean;
  /** ISO timestamp (with offset) until which the customer may cancel; null once the booking is closed. */
  cancellation_deadline: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  created_at: string;
}

export interface CreateBookingPayload {
  /** The vehicle's slug. */
  vehicle: string;
  start_date: string;
  end_date: string;
  pickup_location: string;
  dropoff_location?: string;
  pickup_time?: string;
  dropoff_time?: string;
  notes?: string;
  /** A fresh UUID per booking attempt: a retry or double click returns the original booking. */
  client_token?: string;
  booking_type: BookingType;
}

export interface PaymentMethod {
  code: string;
  display_name: string;
  kind: "cash" | "manual";
  instructions: string;
  account_name: string;
  account_number: string;
  sort_order: number;
}

export interface Payment {
  id: number;
  method: { code: string; display_name: string; kind: "cash" | "manual" };
  amount: number;
  status: PaymentStatus;
  transaction_id: string;
  sender_number: string;
  submitted_at: string | null;
  rejection_reason: string;
  verified_at: string | null;
  refunded_at: string | null;
  created_at: string;
}

export interface SubmitPaymentPayload {
  method: string;
  transaction_id?: string;
  sender_number?: string;
  /** Needed only for manual payments on a "price on request" booking. */
  amount?: number;
}

export interface Policies {
  booking: { cancellation_hours: number; max_rental_days: number };
  timezone: string;
}

export interface Availability {
  vehicle: string;
  is_available: boolean;
  booked_ranges: { start_date: string; end_date: string }[];
  requested: { start_date: string; end_date: string; available: boolean } | null;
}
