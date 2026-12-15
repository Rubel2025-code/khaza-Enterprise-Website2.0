import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ApiError } from "../services/apiClient";
import { cancelBooking, getBooking } from "../services/bookingService";
import { listBookingPayments, listPaymentMethods, submitPayment } from "../services/paymentService";
import { CASH, makeBooking, makeMethod, makePayment } from "../test/fixtures";
import BookingDetail from "./BookingDetail";

vi.mock("../services/bookingService", () => ({ getBooking: vi.fn(), cancelBooking: vi.fn() }));
vi.mock("../services/paymentService", () => ({ listBookingPayments: vi.fn(), listPaymentMethods: vi.fn(), submitPayment: vi.fn() }));

const REF = "KE-ABCD2345";

function renderPage(entry: string | { pathname: string; state?: unknown } = `/account/bookings/${REF}`) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/account/bookings/:reference" element={<BookingDetail />} />
        <Route path="/account/bookings" element={<div>My bookings list</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

const loaded = () => screen.findByRole("heading", { name: "Toyota Axio" });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.mocked(getBooking).mockResolvedValue(makeBooking());
  vi.mocked(listBookingPayments).mockResolvedValue([]);
  vi.mocked(listPaymentMethods).mockResolvedValue([CASH, makeMethod()]);
  vi.mocked(submitPayment).mockResolvedValue(makePayment());
  vi.mocked(cancelBooking).mockResolvedValue(makeBooking({ status: "cancelled" }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("BookingDetail: the booking", () => {
  it("shows everything about the booking", async () => {
    renderPage();
    await loaded();
    expect(screen.getByText(REF)).toBeTruthy();
    expect(screen.getByText("Pending")).toBeTruthy();
    expect(screen.getByText("We have your request and will confirm it shortly.")).toBeTruthy();
    expect(screen.getByText(/10 Mar 2099 – 12 Mar 2099/)).toBeTruthy();
    expect(screen.getByText("Hazrat Shahjalal Airport")).toBeTruthy();
    expect(screen.getByText("· 09:30")).toBeTruthy();
    expect(screen.getByText("Gulshan")).toBeTruthy();
    expect(screen.getAllByText("BDT 9,000").length).toBeGreaterThan(0);
  });

  it("welcomes a customer who has just made the booking", async () => {
    renderPage({ pathname: `/account/bookings/${REF}`, state: { justCreated: true } });
    expect(await screen.findByText("Thank you! We've received your booking request.")).toBeTruthy();
  });

  it("does not show that welcome on a normal visit", async () => {
    renderPage();
    await loaded();
    expect(screen.queryByText("Thank you! We've received your booking request.")).toBeNull();
  });

  it("shows 'price on request' honestly", async () => {
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ total_amount: null, daily_rate: null }));
    renderPage();
    await loaded();
    expect(screen.getByText("Price on request (being confirmed)")).toBeTruthy();
    expect(screen.getByText("The price for this booking is being confirmed by our team.")).toBeTruthy();
  });

  it("says when a booking is not found", async () => {
    vi.mocked(getBooking).mockRejectedValue(new ApiError("Not found.", 404));
    renderPage();
    expect(await screen.findByText("We couldn't find that booking")).toBeTruthy();
  });

  it("offers a retry after a failure", async () => {
    vi.mocked(getBooking).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0, "network"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await loaded()).toBeTruthy();
  });
});

describe("BookingDetail: cancelling", () => {
  it("explains the deadline in Dhaka time", async () => {
    renderPage();
    await loaded();
    expect(screen.getByText("9 Mar 2099, 09:30")).toBeTruthy();
    expect(screen.getByText(/Dhaka time/)).toBeTruthy();
  });

  it("cancels with an optional reason, then shows the booking as cancelled", async () => {
    vi.mocked(getBooking).mockResolvedValueOnce(makeBooking()).mockResolvedValue(
      makeBooking({ status: "cancelled", can_cancel: false, cancellation_deadline: null, cancelled_at: "2099-02-01T10:00:00+06:00", cancellation_reason: "Plans changed" }),
    );
    renderPage();
    await loaded();
    click("Cancel booking");
    type("Reason (optional)", "Plans changed");
    click("Yes, cancel my booking");
    await waitFor(() => expect(cancelBooking).toHaveBeenCalledWith(REF, "Plans changed"));
    expect(await screen.findByText("Cancelled")).toBeTruthy();
    expect(screen.getByText(/Reason: Plans changed/)).toBeTruthy();
    expect(screen.queryByText("Cancel this booking")).toBeNull();
  });

  it("lets the customer change their mind", async () => {
    renderPage();
    await loaded();
    click("Cancel booking");
    click("Keep my booking");
    expect(screen.queryByRole("button", { name: "Yes, cancel my booking" })).toBeNull();
    expect(cancelBooking).not.toHaveBeenCalled();
  });

  it("warns that a payment already sent will need a refund", async () => {
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ payment_status: "paid" }));
    renderPage();
    await loaded();
    click("Cancel booking");
    expect(screen.getByText(/already paid or sent payment details/)).toBeTruthy();
  });

  it("shows the server's refusal and keeps the booking", async () => {
    vi.mocked(cancelBooking).mockRejectedValue(
      new ApiError("Bookings can only be cancelled up to 24 hours before pick-up. Please contact us.", 400, "http", {
        detail: ["Bookings can only be cancelled up to 24 hours before pick-up. Please contact us."],
      }),
    );
    renderPage();
    await loaded();
    click("Cancel booking");
    click("Yes, cancel my booking");
    expect(await screen.findByText(/can only be cancelled up to 24 hours/)).toBeTruthy();
    expect(screen.getByText("Pending")).toBeTruthy();
  });

  it("explains when online cancellation is no longer possible", async () => {
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ can_cancel: false }));
    renderPage();
    await loaded();
    expect(screen.getByText(/online cancellation period has ended/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
  });

  it("offers no cancellation for a booking that is already closed", async () => {
    for (const status of ["cancelled", "completed", "rejected"] as const) {
      vi.mocked(getBooking).mockResolvedValue(makeBooking({ status, can_cancel: false }));
      const { unmount } = renderPage();
      await loaded();
      expect(screen.queryByText("Cancel this booking")).toBeNull();
      unmount();
    }
  });
});

describe("BookingDetail: paying", () => {
  it("shows the payment options when nothing has been paid", async () => {
    renderPage();
    await loaded();
    expect(await screen.findByText("No payment has been made yet.")).toBeTruthy();
    expect(screen.getByLabelText("Cash")).toBeTruthy();
    expect(screen.getByLabelText("bKash")).toBeTruthy();
  });

  it("shows the administrator's instructions and receiving number for a manual method", async () => {
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByLabelText("bKash"));
    expect(screen.getByText("Send the amount to our bKash number.")).toBeTruthy();
    expect(screen.getByText("01700000000")).toBeTruthy();
    expect(screen.getByLabelText("Transaction ID")).toBeTruthy();
  });

  it("submits a transaction ID, then shows that it is being checked", async () => {
    vi.mocked(listBookingPayments).mockResolvedValueOnce([]).mockResolvedValue([makePayment()]);
    vi.mocked(getBooking).mockResolvedValueOnce(makeBooking()).mockResolvedValue(makeBooking({ payment_status: "pending_verification" }));
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByLabelText("bKash"));
    type("Transaction ID", "TX123456");
    click("SUBMIT PAYMENT DETAILS");
    await waitFor(() => expect(submitPayment).toHaveBeenCalledWith(REF, { method: "bkash", transaction_id: "TX123456" }));
    expect(await screen.findByText(/We're checking transaction TX123456/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "SUBMIT PAYMENT DETAILS" })).toBeNull();
  });

  it("includes the sender number when given", async () => {
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByLabelText("bKash"));
    type("Transaction ID", "TX123456");
    type("Number you paid from (optional)", "01711111111");
    click("SUBMIT PAYMENT DETAILS");
    await waitFor(() =>
      expect(submitPayment).toHaveBeenCalledWith(REF, { method: "bkash", transaction_id: "TX123456", sender_number: "01711111111" }),
    );
  });

  it("chooses cash with one click", async () => {
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByLabelText("Cash"));
    expect(screen.getByText("Pay when you pick up the vehicle.")).toBeTruthy();
    click("PAY BY CASH");
    await waitFor(() => expect(submitPayment).toHaveBeenCalledWith(REF, { method: "cash" }));
  });

  it("does not need a choice when there is only one method", async () => {
    vi.mocked(listPaymentMethods).mockResolvedValue([CASH]);
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByRole("button", { name: "PAY BY CASH" }));
    await waitFor(() => expect(submitPayment).toHaveBeenCalledWith(REF, { method: "cash" }));
  });

  it("checks the form before sending", async () => {
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByRole("button", { name: "SUBMIT PAYMENT DETAILS" }));
    expect(screen.getByText("Please choose how you would like to pay.")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("bKash"));
    click("SUBMIT PAYMENT DETAILS");
    expect(screen.getByText("Please enter the transaction ID from your payment.")).toBeTruthy();
    expect(submitPayment).not.toHaveBeenCalled();
  });

  it("asks for the amount when the price was not fixed in advance", async () => {
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ total_amount: null, daily_rate: null }));
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByLabelText("bKash"));
    type("Transaction ID", "TX123456");
    click("SUBMIT PAYMENT DETAILS");
    expect(screen.getByText("Please enter the amount you paid.")).toBeTruthy();
    type("Amount you paid", "2500");
    click("SUBMIT PAYMENT DETAILS");
    await waitFor(() => expect(submitPayment).toHaveBeenCalledWith(REF, { method: "bkash", transaction_id: "TX123456", amount: 2500 }));
  });

  it("shows the server's message, for instance for a transaction ID used before", async () => {
    vi.mocked(submitPayment).mockRejectedValue(
      new ApiError("x", 409, "http", { detail: ["This transaction ID has already been submitted for this payment method."] }),
    );
    renderPage();
    await loaded();
    fireEvent.click(await screen.findByLabelText("bKash"));
    type("Transaction ID", "TX123456");
    click("SUBMIT PAYMENT DETAILS");
    expect(await screen.findByText("This transaction ID has already been submitted for this payment method.")).toBeTruthy();
  });

  it("shows a payment waiting for verification without offering the form again", async () => {
    vi.mocked(listBookingPayments).mockResolvedValue([makePayment()]);
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ payment_status: "pending_verification" }));
    renderPage();
    expect(await screen.findByText(/We're checking transaction TX123456/)).toBeTruthy();
    expect(screen.queryByLabelText("bKash")).toBeNull();
  });

  it("confirms a received payment", async () => {
    vi.mocked(listBookingPayments).mockResolvedValue([makePayment({ status: "paid", verified_at: "2099-01-02T10:00:00+06:00" })]);
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ status: "confirmed", payment_status: "paid" }));
    renderPage();
    expect(await screen.findByText("Payment received. Thank you!")).toBeTruthy();
    expect(screen.queryByLabelText("bKash")).toBeNull();
  });

  it("shows why a payment was rejected and lets the customer try again", async () => {
    vi.mocked(listBookingPayments).mockResolvedValue([makePayment({ status: "rejected", rejection_reason: "Transaction ID not found" })]);
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ payment_status: "rejected" }));
    renderPage();
    expect(await screen.findByText(/Transaction ID not found/)).toBeTruthy();
    expect(screen.getByText("How would you like to pay?")).toBeTruthy();
    expect(screen.getByLabelText("bKash")).toBeTruthy();
  });

  it("lets a customer who chose cash switch to another method", async () => {
    vi.mocked(listBookingPayments).mockResolvedValue([makePayment({ status: "unpaid", method: { code: "cash", display_name: "Cash", kind: "cash" }, transaction_id: "" })]);
    renderPage();
    expect(await screen.findByText(/You chose to pay in cash/)).toBeTruthy();
    expect(screen.getByText("Change how you pay")).toBeTruthy();
  });

  it("lists earlier payments when there are several", async () => {
    vi.mocked(listBookingPayments).mockResolvedValue([
      makePayment({ id: 2, status: "pending_verification", transaction_id: "SECOND01" }),
      makePayment({ id: 1, status: "rejected", transaction_id: "FIRST001", rejection_reason: "Wrong amount" }),
    ]);
    renderPage();
    expect(await screen.findByText("Payment history")).toBeTruthy();
    expect(screen.getByText(/FIRST001/)).toBeTruthy();
  });

  it("needs no payment for a cancelled booking", async () => {
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ status: "cancelled", can_cancel: false }));
    renderPage();
    expect(await screen.findByText("No payment is needed for this booking.")).toBeTruthy();
    expect(screen.queryByLabelText("bKash")).toBeNull();
  });

  it("tells a customer who already paid for a cancelled booking that a refund will be arranged", async () => {
    vi.mocked(listBookingPayments).mockResolvedValue([makePayment({ status: "paid" })]);
    vi.mocked(getBooking).mockResolvedValue(makeBooking({ status: "cancelled", can_cancel: false, payment_status: "paid" }));
    renderPage();
    expect(await screen.findByText(/we'll contact you about a refund/)).toBeTruthy();
  });

  it("says so when no payment methods are set up", async () => {
    vi.mocked(listPaymentMethods).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/No payment methods are available online right now/)).toBeTruthy();
  });

  it("offers a retry when the payment details cannot be loaded", async () => {
    vi.mocked(listBookingPayments).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0, "network"));
    renderPage();
    await loaded();
    expect(await screen.findByText("Cannot reach the server.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No payment has been made yet.")).toBeTruthy();
  });
});
