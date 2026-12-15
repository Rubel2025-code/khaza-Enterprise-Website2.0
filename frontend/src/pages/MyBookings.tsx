import { useState } from "react";
import { Link } from "react-router-dom";
import { BookingStatusBadge, PaymentStatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorState, ListSkeleton } from "../components/StateViews";
import { useAsyncData } from "../hooks/useAsyncData";
import { listBookings } from "../services/bookingService";
import type { Booking, BookingStatus } from "../types/api.types";
import { formatDate, formatMoney } from "../utils/format";

type Tab = "all" | BookingStatus;

const TABS: { value: Tab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "rejected", label: "Not accepted" },
];

const PAGE_SIZE = 10;

function BookingRow({ booking }: { booking: Booking }) {
  return (
    <Link
      to={`/account/bookings/${booking.reference}`}
      className="flex flex-col gap-4 rounded-2xl border border-[#E8E3DF] bg-white p-4 shadow-sm transition hover:shadow-md sm:flex-row sm:items-center"
    >
      {booking.vehicle.primary_image ? (
        <img src={booking.vehicle.primary_image} alt="" className="h-28 w-full rounded-xl object-cover sm:h-20 sm:w-32" />
      ) : (
        <div className="h-28 w-full rounded-xl bg-[#EDEDED] sm:h-20 sm:w-32" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold tracking-widest text-gray-500">{booking.reference}</p>
        <p className="truncate text-lg font-bold text-gray-900">{booking.vehicle.name}</p>
        <p className="text-sm text-gray-600">
          {formatDate(booking.start_date)} – {formatDate(booking.end_date)} · {booking.rental_days} day{booking.rental_days !== 1 ? "s" : ""}
        </p>
        <p className="text-sm text-gray-500">{booking.pickup_location}</p>
      </div>
      <div className="flex flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
        <p className="font-bold text-[#8B1A3A]">{booking.total_amount === null ? "Price on request" : formatMoney(booking.total_amount)}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <BookingStatusBadge status={booking.status} />
          {booking.status !== "cancelled" && booking.status !== "rejected" && <PaymentStatusBadge status={booking.payment_status} />}
        </div>
      </div>
    </Link>
  );
}

export default function MyBookings() {
  const [tab, setTab] = useState<Tab>("all");
  const [page, setPage] = useState(1);

  const bookings = useAsyncData(
    (signal) => listBookings({ status: tab === "all" ? undefined : [tab], page, pageSize: PAGE_SIZE }, signal),
    `${tab}|${page}`,
  );

  const pages = bookings.data ? Math.max(1, Math.ceil(bookings.data.count / PAGE_SIZE)) : 1;

  return (
    <div className="min-h-screen bg-[#F8F5F2] font-['Barlow',sans-serif]">
      <div className="mx-auto max-w-4xl px-4 py-10">
        <Link to="/account" className="text-sm font-semibold text-[#8B1A3A] hover:underline">
          ← My account
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-4xl font-bold text-[#8B1A3A] font-['Barlow_Condensed',sans-serif]">My Bookings</h1>
          <Link to="/rent" className="rounded-full bg-[#8B1A3A] px-5 py-2.5 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-[#6B1229]">
            Book a vehicle
          </Link>
        </div>

        <div className="mt-6 flex gap-2 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTab(t.value);
                setPage(1);
              }}
              aria-pressed={tab === t.value}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${
                tab === t.value ? "bg-[#8B1A3A] text-white" : "bg-white text-gray-600 hover:text-[#8B1A3A]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-6">
          {bookings.status === "error" ? (
            <ErrorState error={bookings.error} onRetry={bookings.reload} />
          ) : bookings.data === undefined ? (
            <ListSkeleton rows={3} />
          ) : bookings.data.results.length === 0 ? (
            tab === "all" ? (
              <div className="py-16 text-center text-gray-500">
                <p>You haven't made any bookings yet.</p>
                <Link to="/rent" className="mt-3 inline-block font-semibold text-[#8B1A3A] hover:underline">
                  Browse vehicles
                </Link>
              </div>
            ) : (
              <EmptyState message={`You have no bookings under "${TABS.find((t) => t.value === tab)?.label}".`} />
            )
          ) : (
            <div className={`space-y-4 transition-opacity ${bookings.isFetching ? "opacity-60" : ""}`}>
              {bookings.data.results.map((booking) => (
                <BookingRow key={booking.reference} booking={booking} />
              ))}
            </div>
          )}
        </div>

        {pages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-4 text-sm">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}
                    className="rounded-full border border-[#8B1A3A] px-4 py-2 font-semibold text-[#8B1A3A] disabled:cursor-not-allowed disabled:opacity-40">
              Previous
            </button>
            <span className="text-gray-500">Page {page} of {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}
                    className="rounded-full border border-[#8B1A3A] px-4 py-2 font-semibold text-[#8B1A3A] disabled:cursor-not-allowed disabled:opacity-40">
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
