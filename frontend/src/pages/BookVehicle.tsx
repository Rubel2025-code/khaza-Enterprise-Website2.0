import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import FormField from "../components/FormField";
import PageLoader from "../components/PageLoader";
import { ErrorState } from "../components/StateViews";
import { useAsyncData } from "../hooks/useAsyncData";
import { ApiError } from "../services/apiClient";
import { createBooking } from "../services/bookingService";
import { getPolicies } from "../services/policyService";
import { getAvailability, getVehicle } from "../services/vehicleService";
import { checkBookingDates, estimateTotal } from "../utils/booking";
import { todayLocal } from "../utils/catalogue";
import { errorMessages } from "../utils/formErrors";
import { formatDate, formatMoney } from "../utils/format";
import { newClientToken } from "../utils/uuid";


function isRentalDurationValid(
  startDate: string,
  endDate: string,
  pickupTime: string,
  dropoffTime: string
): boolean {
  // Both time fields are optional.
  if (!startDate || !endDate || !pickupTime || !dropoffTime) {
    return true;
  }

  // Convert dates into calendar-day numbers.
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);

  const startDay = Date.UTC(sy, sm - 1, sd) / 86400000;
  const endDay = Date.UTC(ey, em - 1, ed) / 86400000;

  // Extract hours and minutes.
  const [pickupHours, pickupMinutes] = pickupTime.split(":").map(Number);
  const [dropoffHours, dropoffMinutes] = dropoffTime.split(":").map(Number);

  const pickupTotal =
    startDay * 1440 + pickupHours * 60 + pickupMinutes;

  const dropoffTotal =
    endDay * 1440 + dropoffHours * 60 + dropoffMinutes;

  // Minimum rental duration: 120 minutes.
  return dropoffTotal - pickupTotal >= 120;
}

interface BookingForm {
  startDate: string;
  endDate: string;
  pickup: string;
  dropoff: string;
  pickupTime: string;
  dropoffTime: string;
  notes: string;
}

const LABELS: Record<string, string> = {
  start_date: "Start date",
  end_date: "End date",
  pickup_location: "Pick-up location",
  dropoff_location: "Drop-off location",
  pickup_time: "Pick-up time",
  dropoff_time: "Drop-off time",
  notes: "Notes",
  vehicle: "Vehicle",
};

function initialForm(params: URLSearchParams): BookingForm {
  // The home page and the catalogue send the visitor's details along in the address.
  return {
    startDate: params.get("start_date") ?? "",
    endDate: params.get("end_date") ?? "",
    pickup: params.get("pickup") ?? "",
    dropoff: params.get("dropoff") ?? "",
    pickupTime: params.get("pickup_time") ?? "",
    dropoffTime: params.get("dropoff_time") ?? "",
    notes: "",
  };
}

export default function BookVehicle() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const vehicleQuery = useAsyncData((signal) => getVehicle(slug, signal), `vehicle:${slug}`);
  const policies = useAsyncData((signal) => getPolicies(signal), "policies");

  const [form, setForm] = useState<BookingForm>(() => initialForm(params));
  const [clientToken] = useState(newClientToken); // one per visit: a double click or retry cannot create two bookings
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const today = todayLocal();
  const maxDays = policies.data?.booking.max_rental_days ?? 90;
  const dates = checkBookingDates(form.startDate, form.endDate, today, maxDays);
  const rentalDurationValid = isRentalDurationValid(
  form.startDate,
  form.endDate,
  form.pickupTime,
  form.dropoffTime
);

  // Ask the server whether the vehicle is free for the chosen dates (the server re-checks when booking).
  const availabilityQuery = useAsyncData(
    (signal) => (dates.ready ? getAvailability(slug, form.startDate, form.endDate, signal) : Promise.resolve(null)),
    dates.ready ? `${slug}|${form.startDate}|${form.endDate}` : "none",
  );
  const answer = availabilityQuery.data;
  const availability =
    dates.ready && answer && answer.requested?.start_date === form.startDate && answer.requested?.end_date === form.endDate
      ? answer
      : null; // ignore an answer that belongs to older dates
  const checking = dates.ready && availability === null && availabilityQuery.status !== "error";
  const unavailable = availability?.requested?.available === false;
  const available = availability?.requested?.available === true;

  const setField = (name: keyof BookingForm) => (value: string) => {
    setForm((previous) => ({ ...previous, [name]: value }));
    setErrors([]);
  };

  // ---- loading / failure of the vehicle itself ----
  const vehicle = vehicleQuery.data && vehicleQuery.data.slug === slug ? vehicleQuery.data : null;
  if (vehicleQuery.status === "error") {
    const notFound = vehicleQuery.error instanceof ApiError && vehicleQuery.error.status === 404;
    return notFound ? (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-[#8B1A3A]">We couldn't find that vehicle</h1>
        <Link to="/rent" className="mt-6 inline-block font-semibold text-[#8B1A3A] hover:underline">
          Browse all vehicles
        </Link>
      </div>
    ) : (
      <ErrorState error={vehicleQuery.error} onRetry={vehicleQuery.reload} />
    );
  }
  if (!vehicle) return <PageLoader label="Loading vehicle…" />;

  const total = dates.ready ? estimateTotal(vehicle.daily_price, dates.days) : null;
  const bookable = vehicle.is_available;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problems: string[] = [];
    if (!form.startDate || !form.endDate) problems.push("Please choose your start and end dates.");
    else if (dates.message) problems.push(dates.message);
    if (!form.pickup.trim()) problems.push("Please tell us where you would like to be picked up.");
    if (unavailable) problems.push("This vehicle isn't available for the dates you chose. Please pick other dates.");
    if (!rentalDurationValid) problems.push("Drop-off must be at least 2 hours after pick-up.");
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      const booking = await createBooking({
        vehicle: slug,
        start_date: form.startDate,
        end_date: form.endDate,
        pickup_location: form.pickup.trim(),
        dropoff_location: form.dropoff.trim() || undefined,
        pickup_time: form.pickupTime || undefined,
        dropoff_time: form.dropoffTime || undefined,
        notes: form.notes.trim() || undefined,
        client_token: clientToken,
      });
      navigate(`/account/bookings/${booking.reference}`, { replace: true, state: { justCreated: true } });
    } catch (err) {
      setErrors(errorMessages(err, LABELS));
    } finally {
      setSubmitting(false);
    }
  };

  const image = vehicle.images[0]?.image;

  return (
    <div className="min-h-screen bg-[#F8F5F2] font-['Barlow',sans-serif]">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Link to="/rent" className="text-sm font-semibold text-[#8B1A3A] hover:underline">
          ← Back to vehicles
        </Link>
        <h1 className="mt-3 text-4xl font-bold text-[#8B1A3A] font-['Barlow_Condensed',sans-serif]">Book {vehicle.name}</h1>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
          <form onSubmit={handleSubmit} noValidate className="space-y-6 rounded-3xl bg-white p-6 shadow-xl md:p-8">
            {!bookable && (
              <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                This vehicle is not available for booking right now. Please choose another vehicle or call us.
              </div>
            )}

            <fieldset disabled={!bookable} className="space-y-6">
              <div>
                <h2 className="mb-3 text-lg font-bold text-gray-800">Rental dates</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField id="book-start" label="Start date" type="date" min={today} value={form.startDate} onChange={setField("startDate")} />
                  <FormField id="book-end" label="End date" type="date" min={form.startDate || today} value={form.endDate} onChange={setField("endDate")} />
                </div>

                {dates.message && <p role="alert" className="mt-3 text-sm text-red-600">{dates.message}</p>}
                {checking && <p role="status" className="mt-3 text-sm text-gray-500">Checking availability…</p>}
                {available && <p role="status" className="mt-3 text-sm font-semibold text-green-700">✓ Available for these dates</p>}
                {unavailable && (
                  <div role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <p className="font-semibold">
                      {availability?.is_available === false
                        ? "This vehicle isn't available for booking right now."
                        : "This vehicle is already booked for some of these dates."}
                    </p>
                    {availability && availability.booked_ranges.length > 0 && (
                      <p className="mt-1">
                        Booked: {availability.booked_ranges.slice(0, 5).map((r) => `${formatDate(r.start_date)} – ${formatDate(r.end_date)}`).join(", ")}
                      </p>
                    )}
                  </div>
                )}
                {availabilityQuery.status === "error" && dates.ready && (
                  <p className="mt-3 text-sm text-amber-700">We couldn't check availability just now. You can still send your request and we'll confirm it.</p>
                )}
              </div>

              <div>
                <h2 className="mb-3 text-lg font-bold text-gray-800">Pick-up and drop-off</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField id="book-pickup" label="Pick-up location" value={form.pickup} onChange={setField("pickup")} placeholder="Required" />
                  <FormField id="book-dropoff" label="Drop-off location" value={form.dropoff} onChange={setField("dropoff")} placeholder="Same as pick-up" />
                  <FormField id="book-pickup-time" label="Pick-up time" type="time" value={form.pickupTime} onChange={setField("pickupTime")} />
                  <FormField id="book-dropoff-time" label="Drop-off time" type="time" value={form.dropoffTime} onChange={setField("dropoffTime")} />
                  {!rentalDurationValid && (
                    <p className="text-sm text-red-600"> Drop-off must be at least 2 hours after pick-up.</p>
                  )}
                </div>
              </div>

              <FormField id="book-notes" label="Notes (optional)" multiline maxLength={1000} value={form.notes} onChange={setField("notes")}
                         placeholder="Anything we should know: number of passengers, luggage, a driver, special requests…" />
            </fieldset>

            {errors.length > 0 && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                {errors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </div>
            )}

            <div>
              <button
                type="submit"
                disabled={submitting || !bookable}
                className="w-full rounded-xl bg-[#8B1A3A] py-3.5 font-bold tracking-wide text-white shadow-md transition-all duration-200 hover:bg-[#6B1229] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "SENDING YOUR REQUEST…" : "REQUEST BOOKING"}
              </button>
              <p className="mt-2 text-center text-xs text-gray-500">This is a booking request. We'll confirm it shortly, and you can arrange payment right after sending it.</p>
            </div>
          </form>

          <aside className="h-fit space-y-4 rounded-3xl bg-white p-6 shadow-xl lg:sticky lg:top-6">
            {image && <img src={image} alt={vehicle.name} className="h-44 w-full rounded-2xl object-cover" />}
            <div>
              <h2 className="text-xl font-bold text-gray-900">{vehicle.name}</h2>
              <p className="text-sm text-gray-500">
                {[vehicle.category, `${vehicle.seating_capacity} seats`, vehicle.transmission, vehicle.fuel_type].join(" · ")}
              </p>
            </div>
            <dl className="space-y-2 border-t border-[#E8E3DF] pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Daily rate</dt>
                <dd className="font-semibold text-gray-800">{vehicle.daily_price === null ? "Price on request" : formatMoney(vehicle.daily_price)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Rental days</dt>
                <dd className="font-semibold text-gray-800">{dates.ready ? dates.days : "—"}</dd>
              </div>
              <div className="flex justify-between border-t border-[#E8E3DF] pt-2 text-base">
                <dt className="font-bold text-gray-800">Total</dt>
                <dd className="font-bold text-[#8B1A3A]">
                  {vehicle.daily_price === null ? "To be confirmed" : total === null ? "—" : formatMoney(total)}
                </dd>
              </div>
            </dl>
            {vehicle.daily_price === null && (
              <p className="text-xs text-gray-500">The price for this vehicle is agreed with our team. We'll confirm it after you send your request.</p>
            )}
            {policies.data && (
              <p className="border-t border-[#E8E3DF] pt-4 text-xs text-gray-500">
                You can cancel online until {policies.data.booking.cancellation_hours} hours before pick-up. Online bookings can be up to{" "}
                {policies.data.booking.max_rental_days} days.
              </p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
