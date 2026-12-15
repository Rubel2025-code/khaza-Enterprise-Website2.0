import { Link, useLocation, useParams } from "react-router-dom";
import CancelBooking from "../components/CancelBooking";
import PageLoader from "../components/PageLoader";
import PaymentPanel from "../components/PaymentPanel";
import { ErrorState } from "../components/StateViews";
import { BookingStatusBadge } from "../components/StatusBadge";
import { useAsyncData } from "../hooks/useAsyncData";
import { ApiError } from "../services/apiClient";
import { getBooking } from "../services/bookingService";
import { listBookingPayments, listPaymentMethods } from "../services/paymentService";
import { BOOKING_STATUS } from "../utils/booking";
import { errorText } from "../utils/formErrors";
import { formatDate, formatDateTime, formatMoney, formatTime } from "../utils/format";

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-widest text-gray-500">{label}</dt>
      <dd className="mt-1 text-sm text-gray-800">{children}</dd>
    </div>
  );
}

export default function BookingDetail() {
  const { reference = "" } = useParams();
  const location = useLocation();
  const justCreated = (location.state as { justCreated?: boolean } | null)?.justCreated === true;

  const bookingQuery = useAsyncData((signal) => getBooking(reference, signal), `booking:${reference}`);
  const paymentsQuery = useAsyncData((signal) => listBookingPayments(reference, signal), `payments:${reference}`);
  const methodsQuery = useAsyncData((signal) => listPaymentMethods(signal), "payment-methods");

  const reloadBooking = bookingQuery.reload;
  const reloadPayments = paymentsQuery.reload;
  const refreshAll = () => {
    reloadBooking();
    reloadPayments();
  };

  const booking = bookingQuery.data && bookingQuery.data.reference === reference ? bookingQuery.data : null;

  if (bookingQuery.status === "error") {
    const notFound = bookingQuery.error instanceof ApiError && bookingQuery.error.status === 404;
    return notFound ? (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-[#8B1A3A]">We couldn't find that booking</h1>
        <Link to="/account/bookings" className="mt-6 inline-block font-semibold text-[#8B1A3A] hover:underline">
          Back to my bookings
        </Link>
      </div>
    ) : (
      <ErrorState error={bookingQuery.error} onRetry={bookingQuery.reload} />
    );
  }
  if (!booking) return <PageLoader label="Loading your booking…" />;

  const meta = BOOKING_STATUS[booking.status];
  const payments = paymentsQuery.data && paymentsQuery.status !== "error" ? paymentsQuery.data : undefined;

  return (
    <div className="min-h-screen bg-[#F8F5F2] font-['Barlow',sans-serif]">
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
        <Link to="/account/bookings" className="text-sm font-semibold text-[#8B1A3A] hover:underline">
          ← My bookings
        </Link>

        {justCreated && (
          <div role="status" className="rounded-2xl border border-green-200 bg-green-50 px-5 py-4 text-sm text-green-800">
            <p className="font-bold">Thank you! We've received your booking request.</p>
            <p className="mt-1">Your reference is <strong>{booking.reference}</strong>. We'll confirm it shortly, and you can arrange payment below.</p>
          </div>
        )}

        <section className="space-y-6 rounded-3xl bg-white p-6 shadow-xl md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-widest text-gray-500">{booking.reference}</p>
              <h1 className="text-3xl font-bold text-[#8B1A3A] font-['Barlow_Condensed',sans-serif]">{booking.vehicle.name}</h1>
            </div>
            <BookingStatusBadge status={booking.status} />
          </div>

          {meta && <p className="rounded-xl bg-[#F8F5F2] px-4 py-3 text-sm text-gray-700">{meta.help}</p>}
          {booking.status === "cancelled" && (
            <p className="text-sm text-gray-600">
              {booking.cancelled_at && <>Cancelled on {formatDateTime(booking.cancelled_at)}. </>}
              {booking.cancellation_reason && <>Reason: {booking.cancellation_reason}</>}
            </p>
          )}

          {booking.vehicle.primary_image && (
            <img src={booking.vehicle.primary_image} alt={booking.vehicle.name} className="h-52 w-full rounded-2xl object-cover" />
          )}

          <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <Detail label="Dates">
              {formatDate(booking.start_date)} – {formatDate(booking.end_date)}
              <span className="text-gray-500"> ({booking.rental_days} day{booking.rental_days !== 1 ? "s" : ""})</span>
            </Detail>
            <Detail label="Total">
              {booking.total_amount === null ? "Price on request (being confirmed)" : formatMoney(booking.total_amount)}
              {booking.daily_rate !== null && <span className="text-gray-500"> · {formatMoney(booking.daily_rate)} per day</span>}
            </Detail>
            <Detail label="Pick-up">
              {booking.pickup_location}
              {booking.pickup_time && <span className="text-gray-500"> · {formatTime(booking.pickup_time)}</span>}
            </Detail>
            <Detail label="Drop-off">
              {booking.dropoff_location}
              {booking.dropoff_time && <span className="text-gray-500"> · {formatTime(booking.dropoff_time)}</span>}
            </Detail>
            {booking.notes && <Detail label="Your notes">{booking.notes}</Detail>}
            <Detail label="Requested on">{formatDateTime(booking.created_at)}</Detail>
          </dl>
        </section>

        <CancelBooking booking={booking} onCancelled={refreshAll} />

        {paymentsQuery.status === "error" || methodsQuery.status === "error" ? (
          <section className="rounded-3xl bg-white p-6 shadow-xl md:p-8">
            <h2 className="text-lg font-bold text-gray-800">Payment</h2>
            <p role="alert" className="mt-2 text-sm text-red-600">
              {errorText(paymentsQuery.status === "error" ? paymentsQuery.error : methodsQuery.error)}
            </p>
            <button type="button" className="mt-3 font-semibold text-[#8B1A3A] hover:underline"
                    onClick={() => { reloadPayments(); methodsQuery.reload(); }}>
              Try again
            </button>
          </section>
        ) : payments === undefined || methodsQuery.data === undefined ? (
          <PageLoader label="Loading payment details…" />
        ) : (
          <PaymentPanel booking={booking} payments={payments} methods={methodsQuery.data} onChanged={refreshAll} />
        )}
      </div>
    </div>
  );
}
