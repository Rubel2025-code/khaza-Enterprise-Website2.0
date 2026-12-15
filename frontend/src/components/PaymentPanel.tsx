import { useState } from "react";
import { submitPayment } from "../services/paymentService";
import type { Booking, Payment, PaymentMethod, SubmitPaymentPayload } from "../types/api.types";
import { canSubmitPayment } from "../utils/booking";
import { errorMessages } from "../utils/formErrors";
import { formatDateTime, formatMoney } from "../utils/format";
import FormField from "./FormField";
import { PaymentStatusBadge } from "./StatusBadge";

interface PaymentPanelProps {
  booking: Booking;
  /** Payment history, newest first. */
  payments: Payment[];
  /** Active methods the administrator configured. */
  methods: PaymentMethod[];
  /** Reload the booking and its payments after something changed. */
  onChanged: () => void;
}

const LABELS: Record<string, string> = {
  method: "Payment method",
  transaction_id: "Transaction ID",
  sender_number: "Sender number",
  amount: "Amount",
};

function statusMessage(latest: Payment): string {
  switch (latest.status) {
    case "unpaid":
      return latest.method.kind === "cash"
        ? "You chose to pay in cash. Please pay when you pick up the vehicle; we'll mark it as paid once we receive it."
        : "Your payment hasn't been submitted yet.";
    case "pending_verification":
      return `Thank you! We're checking transaction ${latest.transaction_id}. This can take a little while, and the status here will update when we're done.`;
    case "paid":
      return "Payment received. Thank you!";
    case "rejected":
      return `We couldn't verify your last payment${latest.rejection_reason ? `: ${latest.rejection_reason}` : "."} Please check the details and submit them again.`;
    case "refunded":
      return "This payment was refunded.";
    default:
      return "";
  }
}

/** Choose how to pay and send the details. Nothing is verified automatically: an administrator confirms every payment. */
export default function PaymentPanel({ booking, payments, methods, onChanged }: PaymentPanelProps) {
  const latest = payments[0];
  const canPay = canSubmitPayment(booking, latest);

  const [chosen, setChosen] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [senderNumber, setSenderNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  // With a single option there is nothing to choose.
  const selected = methods.find((m) => m.code === chosen) ?? (methods.length === 1 ? methods[0] : undefined);
  const needsAmount = selected?.kind === "manual" && booking.total_amount === null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) {
      setErrors(["Please choose how you would like to pay."]);
      return;
    }
    const payload: SubmitPaymentPayload = { method: selected.code };
    if (selected.kind === "manual") {
      if (!transactionId.trim()) {
        setErrors(["Please enter the transaction ID from your payment."]);
        return;
      }
      payload.transaction_id = transactionId.trim();
      if (senderNumber.trim()) payload.sender_number = senderNumber.trim();
      if (needsAmount) {
        const value = Number(amount);
        if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
          setErrors(["Please enter the amount you paid."]);
          return;
        }
        payload.amount = value;
      }
    }

    setBusy(true);
    setErrors([]);
    try {
      await submitPayment(booking.reference, payload);
      setTransactionId("");
      setSenderNumber("");
      setAmount("");
      onChanged();
    } catch (err) {
      setErrors(errorMessages(err, LABELS));
    } finally {
      setBusy(false);
    }
  };

  const closed = booking.status === "cancelled" || booking.status === "rejected";

  return (
    <section className="rounded-3xl bg-white p-6 shadow-xl md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-gray-800">Payment</h2>
        {!closed && <PaymentStatusBadge status={booking.payment_status} />}
      </div>

      <p className="mt-2 text-sm text-gray-600">
        {booking.total_amount === null
          ? "The price for this booking is being confirmed by our team."
          : <>Amount due: <strong>{formatMoney(booking.total_amount)}</strong></>}
      </p>

      {latest && !closed && (
        <p className="mt-3 rounded-xl bg-[#F8F5F2] px-4 py-3 text-sm text-gray-700">{statusMessage(latest)}</p>
      )}
      {closed && (
        <p className="mt-3 text-sm text-gray-600">
          {payments.length > 0
            ? "This booking is closed. If you already paid, we'll contact you about a refund."
            : "No payment is needed for this booking."}
        </p>
      )}
      {!latest && !closed && <p className="mt-3 text-sm text-gray-600">No payment has been made yet.</p>}

      {canPay && (
        methods.length === 0 ? (
          <p className="mt-4 text-sm text-gray-600">No payment methods are available online right now. Please contact us to arrange payment.</p>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5 border-t border-[#E8E3DF] pt-5">
            <h3 className="font-semibold text-gray-800">{latest?.status === "unpaid" ? "Change how you pay" : "How would you like to pay?"}</h3>

            <div role="radiogroup" aria-label="Payment method" className="grid gap-3 sm:grid-cols-2">
              {methods.map((method) => (
                <label key={method.code}
                       className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                         selected?.code === method.code ? "border-[#8B1A3A] bg-[#8B1A3A]/5 text-[#8B1A3A]" : "border-[#E8E3DF] text-gray-700"
                       }`}>
                  <input type="radio" name="payment-method" value={method.code} checked={selected?.code === method.code}
                         onChange={() => { setChosen(method.code); setErrors([]); }} />
                  {method.display_name}
                </label>
              ))}
            </div>

            {selected && (
              <div className="space-y-4">
                {(selected.instructions || selected.account_number) && (
                  <div className="rounded-xl bg-[#F8F5F2] px-4 py-3 text-sm text-gray-700">
                    {selected.instructions && <p>{selected.instructions}</p>}
                    {selected.account_number && (
                      <p className="mt-2">
                        {selected.account_name ? `${selected.account_name}: ` : "Send to: "}
                        <strong className="select-all">{selected.account_number}</strong>
                      </p>
                    )}
                  </div>
                )}

                {selected.kind === "manual" && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <FormField id="pay-transaction" label="Transaction ID" value={transactionId} onChange={setTransactionId}
                               placeholder="From your payment confirmation" />
                    <FormField id="pay-sender" label="Number you paid from (optional)" value={senderNumber} onChange={setSenderNumber} />
                    {needsAmount && (
                      <FormField id="pay-amount" label="Amount you paid" type="number" value={amount} onChange={setAmount} />
                    )}
                  </div>
                )}
              </div>
            )}

            {errors.length > 0 && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                {errors.map((message) => (
                  <p key={message}>{message}</p>
                ))}
              </div>
            )}

            <button type="submit" disabled={busy}
                    className="rounded-xl bg-[#8B1A3A] px-6 py-3 font-bold tracking-wide text-white shadow-md transition hover:bg-[#6B1229] disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? "SENDING…" : selected?.kind === "cash" ? "PAY BY CASH" : "SUBMIT PAYMENT DETAILS"}
            </button>
          </form>
        )
      )}

      {payments.length > 1 && (
        <div className="mt-6 border-t border-[#E8E3DF] pt-5">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-widest text-gray-500">Payment history</h3>
          <ul className="space-y-3">
            {payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-gray-700">
                  {payment.method.display_name}
                  {payment.transaction_id && ` · ${payment.transaction_id}`}
                  <span className="text-gray-400"> · {formatDateTime(payment.created_at)}</span>
                </span>
                <PaymentStatusBadge status={payment.status} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
