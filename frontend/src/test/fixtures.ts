import type { Booking, Faq, Paginated, Payment, PaymentMethod, Vehicle, VehicleDetail } from "../types/api.types";

export function makeVehicle(overrides: Partial<VehicleDetail> = {}): VehicleDetail {
  return {
    id: 1, slug: "toyota-axio", name: "Toyota Axio", brand: "TOYOTA", model: "Axio", group: "Economy Sedan", year: null,
    category: "Sedan", transmission: "Automatic", fuel_type: "Hybrid", seating_capacity: 5, doors: 4, daily_price: null,
    is_available: true, is_featured: false,
    images: [{ id: 1, image: "https://cdn.example/axio.jpg", alt_text: "", is_primary: true, sort_order: 0 }],
    description: "A comfortable hybrid sedan.", features: ["Air conditioning", "USB charging"],
    ...overrides,
  };
}

export function page(results: Vehicle[]): Paginated<Vehicle> {
  return { count: results.length, next: null, previous: null, results };
}

export function makeFaq(overrides: Partial<Faq> = {}): Faq {
  return { id: 1, question: "How can I book a car?", answer: "Call us or use the website.", ...overrides };
}

export function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    reference: "KE-ABCD2345", status: "pending",
    vehicle: { id: 1, slug: "toyota-axio", name: "Toyota Axio", category: "Sedan", primary_image: "https://cdn.example/axio.jpg" },
    start_date: "2099-03-10", end_date: "2099-03-12", rental_days: 3, daily_rate: 3000, total_amount: 9000,
    pickup_location: "Hazrat Shahjalal Airport", dropoff_location: "Gulshan", pickup_time: "09:30:00", dropoff_time: null, notes: "",
    payment_status: "unpaid", can_cancel: true, cancellation_deadline: "2099-03-09T09:30:00+06:00",
    cancelled_at: null, cancellation_reason: "", created_at: "2099-01-01T10:00:00+06:00",
    ...overrides,
  };
}

export function makeMethod(overrides: Partial<PaymentMethod> = {}): PaymentMethod {
  return {
    code: "bkash", display_name: "bKash", kind: "manual", instructions: "Send the amount to our bKash number.",
    account_name: "Khaza Enterprise", account_number: "01700000000", sort_order: 1, ...overrides,
  };
}

export const CASH = makeMethod({ code: "cash", display_name: "Cash", kind: "cash", instructions: "Pay when you pick up the vehicle.", account_name: "", account_number: "", sort_order: 0 });

export function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: 1, method: { code: "bkash", display_name: "bKash", kind: "manual" }, amount: 9000, status: "pending_verification",
    transaction_id: "TX123456", sender_number: "", submitted_at: "2099-01-01T10:05:00+06:00", rejection_reason: "",
    verified_at: null, refunded_at: null, created_at: "2099-01-01T10:05:00+06:00", ...overrides,
  };
}
