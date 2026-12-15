import { describe, expect, it } from "vitest";
import { makeBooking, makePayment } from "../test/fixtures";
import { BOOKING_STATUS, PAYMENT_STATUS, bookingSearchParams, canSubmitPayment, checkBookingDates, estimateTotal, rentalDays } from "./booking";

describe("rentalDays", () => {
  it("counts both the first and the last day, across month, year and leap-year boundaries", () => {
    expect(rentalDays("2027-03-05", "2027-03-05")).toBe(1);
    expect(rentalDays("2027-03-05", "2027-03-07")).toBe(3);
    expect(rentalDays("2027-01-30", "2027-02-02")).toBe(4);
    expect(rentalDays("2027-12-30", "2028-01-02")).toBe(4);
    expect(rentalDays("2028-02-28", "2028-03-01")).toBe(3);
  });
});

describe("estimateTotal", () => {
  it("multiplies exactly and treats a missing price as 'on request'", () => {
    expect(estimateTotal(3000, 3)).toBe(9000);
    expect(estimateTotal(3500.5, 3)).toBe(10501.5);
    expect(estimateTotal(0.1, 3)).toBe(0.3);
    expect(estimateTotal(null, 5)).toBeNull();
  });
});

describe("checkBookingDates", () => {
  const today = "2027-03-10";
  it("stays quiet until the visitor enters a date", () => {
    expect(checkBookingDates("", "", today, 90)).toEqual({ ready: false, days: 0, message: null });
  });
  it("explains each problem", () => {
    expect(checkBookingDates("2027-03-12", "", today, 90).message).toMatch(/both a start date and an end date/);
    expect(checkBookingDates("2027-03-12", "2027-03-11", today, 90).message).toMatch(/end date cannot be before/);
    expect(checkBookingDates("2027-03-01", "2027-03-11", today, 90).message).toMatch(/in the past/);
  });
  it("accepts a valid range and enforces the longest rental", () => {
    expect(checkBookingDates("2027-03-10", "2027-03-12", today, 90)).toEqual({ ready: true, days: 3, message: null });
    expect(checkBookingDates("2027-03-10", "2027-06-07", today, 90).ready).toBe(true); // exactly 90 days
    const tooLong = checkBookingDates("2027-03-10", "2027-06-08", today, 90); // 91 days
    expect(tooLong.ready).toBe(false);
    expect(tooLong.message).toMatch(/limited to 90 days/);
  });
});

describe("bookingSearchParams", () => {
  it("carries only the booking details", () => {
    expect(bookingSearchParams("")).toBe("");
    expect(bookingSearchParams("?category=SUV&search=prado")).toBe("");
    const carried = new URLSearchParams(bookingSearchParams("?category=SUV&pickup=Dhaka+Airport&start_date=2027-03-12&end_date=2027-03-14&x=1"));
    expect(Object.fromEntries(carried)).toEqual({ pickup: "Dhaka Airport", start_date: "2027-03-12", end_date: "2027-03-14" });
  });
});

describe("canSubmitPayment", () => {
  it("offers the form only for payable bookings with nothing waiting or settled", () => {
    const open = makeBooking({ status: "confirmed" });
    expect(canSubmitPayment(open, undefined)).toBe(true);
    expect(canSubmitPayment(open, makePayment({ status: "unpaid" }))).toBe(true);
    expect(canSubmitPayment(open, makePayment({ status: "rejected" }))).toBe(true);
    expect(canSubmitPayment(open, makePayment({ status: "refunded" }))).toBe(true);
    expect(canSubmitPayment(open, makePayment({ status: "pending_verification" }))).toBe(false);
    expect(canSubmitPayment(open, makePayment({ status: "paid" }))).toBe(false);
    for (const status of ["cancelled", "rejected", "completed"] as const) {
      expect(canSubmitPayment(makeBooking({ status }), undefined)).toBe(false);
    }
  });
});

describe("status tables", () => {
  it("label every status", () => {
    for (const meta of Object.values(BOOKING_STATUS)) expect(meta.label && meta.help).toBeTruthy();
    for (const meta of Object.values(PAYMENT_STATUS)) expect(meta.label).toBeTruthy();
  });
});
