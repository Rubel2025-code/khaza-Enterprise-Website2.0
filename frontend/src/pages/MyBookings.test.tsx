import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "../services/apiClient";
import { listBookings } from "../services/bookingService";
import { makeBooking } from "../test/fixtures";
import type { Booking } from "../types/api.types";
import MyBookings from "./MyBookings";

vi.mock("../services/bookingService", () => ({ listBookings: vi.fn() }));

const pending = makeBooking();
const confirmed = makeBooking({
  reference: "KE-ZZZZ9999", status: "confirmed", payment_status: "paid", total_amount: null, daily_rate: null,
  vehicle: { id: 2, slug: "toyota-prado", name: "Toyota Prado", category: "SUV", primary_image: null },
});
const cancelled = makeBooking({ reference: "KE-CANC0001", status: "cancelled", payment_status: "unpaid" });

const reply = (results: Booking[], count = results.length) => ({ count, next: null, previous: null, results });
const lastCall = () => vi.mocked(listBookings).mock.calls.at(-1)?.[0];
const row = (reference: string) => screen.getByRole("link", { name: new RegExp(reference) });
const renderPage = () => render(<MemoryRouter><MyBookings /></MemoryRouter>);

beforeEach(() => {
  vi.mocked(listBookings).mockResolvedValue(reply([pending, confirmed, cancelled]));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("MyBookings", () => {
  it("lists the customer's bookings with dates, price and status, each linking to its page", async () => {
    renderPage();
    expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
    await screen.findByRole("link", { name: /KE-ABCD2345/ });
    const first = within(row("KE-ABCD2345"));
    expect(row("KE-ABCD2345").getAttribute("href")).toBe("/account/bookings/KE-ABCD2345");
    expect(first.getByText(/10 Mar 2099 – 12 Mar 2099/)).toBeTruthy();
    expect(first.getByText("BDT 9,000")).toBeTruthy();
    expect(first.getByText("Pending")).toBeTruthy();
    expect(first.getByText("Unpaid")).toBeTruthy();

    const second = within(row("KE-ZZZZ9999"));
    expect(second.getByText("Price on request")).toBeTruthy();
    expect(second.getByText("Confirmed")).toBeTruthy();
    expect(second.getByText("Paid")).toBeTruthy();
  });

  it("does not show a payment badge on a cancelled booking", async () => {
    renderPage();
    await screen.findByRole("link", { name: /KE-ABCD2345/ });
    const closed = within(row("KE-CANC0001"));
    expect(closed.getByText("Cancelled")).toBeTruthy();
    expect(closed.queryByText("Unpaid")).toBeNull();
  });

  it("filters by status through the API and goes back to the first page", async () => {
    renderPage();
    await screen.findByRole("link", { name: /KE-ABCD2345/ });
    fireEvent.click(screen.getByRole("button", { name: "Confirmed" }));
    await waitFor(() => expect(lastCall()).toMatchObject({ status: ["confirmed"], page: 1 }));
    expect(screen.getByRole("button", { name: "Confirmed" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("invites a first booking when there are none", async () => {
    vi.mocked(listBookings).mockResolvedValue(reply([]));
    renderPage();
    expect(await screen.findByText("You haven't made any bookings yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Browse vehicles" }).getAttribute("href")).toBe("/rent");
  });

  it("explains an empty filter", async () => {
    renderPage();
    await screen.findByRole("link", { name: /KE-ABCD2345/ });
    vi.mocked(listBookings).mockResolvedValue(reply([]));
    fireEvent.click(screen.getByRole("button", { name: "Not accepted" }));
    expect(await screen.findByText('You have no bookings under "Not accepted".')).toBeTruthy();
  });

  it("explains a failure and retries", async () => {
    vi.mocked(listBookings).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0, "network"));
    renderPage();
    expect(await screen.findByText("Cannot reach the server.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /KE-ABCD2345/ })).toBeTruthy();
  });

  it("pages through a long history", async () => {
    vi.mocked(listBookings).mockResolvedValue(reply([pending], 25));
    renderPage();
    expect(await screen.findByText("Page 1 of 3")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(lastCall()).toMatchObject({ page: 2, pageSize: 10 }));
    expect(await screen.findByText("Page 2 of 3")).toBeTruthy();
  });

  it("shows no pager for a single page", async () => {
    renderPage();
    await screen.findByRole("link", { name: /KE-ABCD2345/ });
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });
});
