import { describe, expect, it } from "vitest";
import { formatDate, formatDeadline, formatMoney, formatTime } from "./format";

describe("format", () => {
  it("shows money with the currency code", () => {
    expect(formatMoney(3500)).toBe("BDT 3,500");
    expect(formatMoney(10501.5)).toBe("BDT 10,501.5");
    expect(formatMoney(0)).toBe("BDT 0");
  });
  it("shows calendar dates exactly as entered, whatever the visitor's time zone", () => {
    expect(formatDate("2027-03-05")).toBe("5 Mar 2027");
    expect(formatDate("2027-12-31")).toBe("31 Dec 2027");
    expect(formatDate("2027-01-01")).toBe("1 Jan 2027");
  });
  it("shortens times and tolerates blanks", () => {
    expect(formatTime("09:30:00")).toBe("09:30");
    expect(formatTime(null)).toBe("");
    expect(formatTime("")).toBe("");
  });
  it("shows deadlines in Dhaka time", () => {
    expect(formatDeadline("2027-03-09T11:00:00+06:00")).toBe("9 Mar 2027, 11:00");
    expect(formatDeadline("2027-03-09T05:00:00Z")).toBe("9 Mar 2027, 11:00");
  });
});
