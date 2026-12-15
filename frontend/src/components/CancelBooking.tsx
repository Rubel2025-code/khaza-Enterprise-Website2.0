import { useState } from "react";
import { cancelBooking } from "../services/bookingService";
import type { Booking } from "../types/api.types";
import { errorMessages } from "../utils/formErrors";
import { formatDeadline } from "../utils/format";

interface CancelBookingProps {
  booking: Booking;
  /** Called after the server accepted the cancellation, so the page can reload. */
  onCancelled: () => void;
}

/** Customer cancellation. The rule (notice period) is enforced by the server; this only explains it. */
export default function CancelBooking({ booking, onCancelled }: CancelBookingProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  if (booking.status !== "pending" && booking.status !== "confirmed") return null;

  if (!booking.can_cancel) {
    return (
      <section className="rounded-3xl bg-white p-6 shadow-xl md:p-8">
        <h2 className="text-lg font-bold text-gray-800">Cancel this booking</h2>
        <p className="mt-2 text-sm text-gray-600">
          The online cancellation period has ended. Please call us if you need to change or cancel this booking.
        </p>
      </section>
    );
  }

  const mayHavePaid = booking.payment_status === "paid" || booking.payment_status === "pending_verification";

  const confirm = async () => {
    setBusy(true);
    setErrors([]);
    try {
      await cancelBooking(booking.reference, reason.trim());
      onCancelled();
    } catch (err) {
      setErrors(errorMessages(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-3xl bg-white p-6 shadow-xl md:p-8">
      <h2 className="text-lg font-bold text-gray-800">Cancel this booking</h2>
      {booking.cancellation_deadline && (
        <p className="mt-2 text-sm text-gray-600">
          You can cancel online until <strong>{formatDeadline(booking.cancellation_deadline)}</strong> (Dhaka time).
        </p>
      )}

      {!open ? (
        <button type="button" onClick={() => setOpen(true)}
                className="mt-4 rounded-full border border-red-300 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-50">
          Cancel booking
        </button>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="cancel-reason" className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-gray-600">
              Reason (optional)
            </label>
            <textarea id="cancel-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
                      className="w-full resize-none rounded-xl border border-[#E8E3DF] px-4 py-3 text-sm focus:border-[#8B1A3A] focus:outline-none focus:ring-2 focus:ring-[#8B1A3A]/40" />
          </div>
          {mayHavePaid && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              You have already paid or sent payment details for this booking. After you cancel, we'll contact you about your refund.
            </p>
          )}
          {errors.length > 0 && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
              {errors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={confirm}
                    className="rounded-full bg-red-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? "Cancelling…" : "Yes, cancel my booking"}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)}
                    className="rounded-full border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">
              Keep my booking
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
