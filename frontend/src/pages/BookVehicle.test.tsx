import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ApiError } from "../services/apiClient";
import { createBooking } from "../services/bookingService";
import { getPolicies } from "../services/policyService";
import { getAvailability, getVehicle } from "../services/vehicleService";
import { makeBooking, makeVehicle } from "../test/fixtures";
import BookVehicle from "./BookVehicle";

vi.mock("../services/vehicleService", () => ({ getVehicle: vi.fn(), getAvailability: vi.fn() }));
vi.mock("../services/policyService", () => ({ getPolicies: vi.fn() }));
vi.mock("../services/bookingService", () => ({ createBooking: vi.fn() }));

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PREFILLED = "/book/toyota-axio?start_date=2099-03-10&end_date=2099-03-12&pickup=Hazrat%20Shahjalal%20Airport";

function Created() {
  const location = useLocation();
  const state = location.state as { justCreated?: boolean } | null;
  return <div data-testid="created">{`${location.pathname}|${String(state?.justCreated)}`}</div>;
}

function renderAt(url = PREFILLED) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/book/:slug" element={<BookVehicle />} />
        <Route path="/account/bookings/:reference" element={<Created />} />
      </Routes>
    </MemoryRouter>,
  );
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: /request booking|sending your request/i }));
const ready = () => screen.findByText("Book Toyota Axio");

function availability(available: boolean, bookedRanges: { start_date: string; end_date: string }[] = [], vehicleOn = true) {
  vi.mocked(getAvailability).mockImplementation(async (_slug, start, end) => ({
    vehicle: "toyota-axio", is_available: vehicleOn, booked_ranges: bookedRanges,
    requested: { start_date: start ?? "", end_date: end ?? "", available },
  }));
}

beforeEach(() => {
  vi.mocked(getVehicle).mockResolvedValue(makeVehicle({ daily_price: 3000 }));
  vi.mocked(getPolicies).mockResolvedValue({ booking: { cancellation_hours: 24, max_rental_days: 90 }, timezone: "Asia/Dhaka" });
  availability(true);
  vi.mocked(createBooking).mockResolvedValue(makeBooking());
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("BookVehicle: the form", () => {
  it("shows the vehicle, fills in what the visitor already entered, and works out the price", async () => {
    renderAt();
    await ready();
    expect(field("Start date").value).toBe("2099-03-10");
    expect(field("End date").value).toBe("2099-03-12");
    expect(field("Pick-up location").value).toBe("Hazrat Shahjalal Airport");
    expect(screen.getByText("BDT 3,000")).toBeTruthy(); // daily rate
    expect(screen.getByText("BDT 9,000")).toBeTruthy(); // 3 days
    expect(await screen.findByText(/cancel online until 24 hours before pick-up/)).toBeTruthy();
  });

  it("explains a 'price on request' vehicle instead of inventing a total", async () => {
    vi.mocked(getVehicle).mockResolvedValue(makeVehicle({ daily_price: null }));
    renderAt();
    await ready();
    expect(screen.getByText("Price on request")).toBeTruthy();
    expect(screen.getByText("To be confirmed")).toBeTruthy();
  });

  it("recalculates when the dates change", async () => {
    renderAt();
    await ready();
    type("End date", "2099-03-14");
    expect(screen.getByText("BDT 15,000")).toBeTruthy(); // 5 days
  });
});

describe("BookVehicle: availability", () => {
  it("confirms when the vehicle is free", async () => {
    renderAt();
    expect(await screen.findByText("✓ Available for these dates")).toBeTruthy();
    expect(getAvailability).toHaveBeenCalledWith("toyota-axio", "2099-03-10", "2099-03-12", expect.anything());
  });

  it("shows when it is already booked and refuses to send the request", async () => {
    availability(false, [{ start_date: "2099-03-11", end_date: "2099-03-13" }]);
    renderAt();
    expect(await screen.findByText("This vehicle is already booked for some of these dates.")).toBeTruthy();
    expect(screen.getByText(/Booked: 11 Mar 2099 – 13 Mar 2099/)).toBeTruthy();
    submit();
    expect(screen.getByText("This vehicle isn't available for the dates you chose. Please pick other dates.")).toBeTruthy();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("says so when an administrator switched the vehicle off", async () => {
    availability(false, [], false);
    renderAt();
    expect(await screen.findByText("This vehicle isn't available for booking right now.")).toBeTruthy();
  });

  it("does not stop the visitor if the check itself fails", async () => {
    vi.mocked(getAvailability).mockRejectedValue(new ApiError("Cannot reach the server.", 0, "network"));
    renderAt();
    expect(await screen.findByText(/We couldn't check availability just now/)).toBeTruthy();
    submit();
    await waitFor(() => expect(createBooking).toHaveBeenCalled());
  });
});

describe("BookVehicle: checks before sending", () => {
  it("asks for dates and a pick-up place", async () => {
    renderAt("/book/toyota-axio");
    await ready();
    submit();
    expect(screen.getByText("Please choose your start and end dates.")).toBeTruthy();
    expect(screen.getByText("Please tell us where you would like to be picked up.")).toBeTruthy();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("rejects an end date before the start date", async () => {
    renderAt("/book/toyota-axio?start_date=2099-03-12&end_date=2099-03-10&pickup=Dhaka");
    await ready();
    expect(screen.getAllByText("The end date cannot be before the start date.").length).toBeGreaterThan(0);
    submit();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("enforces the longest rental the server allows", async () => {
    renderAt("/book/toyota-axio?start_date=2099-03-10&end_date=2099-09-10&pickup=Dhaka");
    await ready();
    expect((await screen.findAllByText(/limited to 90 days/)).length).toBeGreaterThan(0);
    submit();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("blocks booking a vehicle that is switched off", async () => {
    vi.mocked(getVehicle).mockResolvedValue(makeVehicle({ is_available: false }));
    renderAt();
    await ready();
    expect(screen.getByText(/not available for booking right now/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "REQUEST BOOKING" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("BookVehicle: sending the request", () => {
  it("sends everything in the shape the server expects, then opens the new booking", async () => {
    renderAt();
    await ready();
    type("Drop-off location", "Gulshan");
    type("Pick-up time", "09:30");
    type("Drop-off time", "18:00");
    type("Notes (optional)", "Two suitcases");
    submit();
    expect(await screen.findByTestId("created")).toBeTruthy();
    expect(createBooking).toHaveBeenCalledWith({
      vehicle: "toyota-axio", start_date: "2099-03-10", end_date: "2099-03-12", pickup_location: "Hazrat Shahjalal Airport",
      dropoff_location: "Gulshan", pickup_time: "09:30", dropoff_time: "18:00", notes: "Two suitcases",
      client_token: expect.stringMatching(V4),
    });
    expect(screen.getByTestId("created").textContent).toBe("/account/bookings/KE-ABCD2345|true");
  });

  it("leaves out the optional fields that were not filled in", async () => {
    renderAt();
    await ready();
    submit();
    await waitFor(() => expect(createBooking).toHaveBeenCalled());
    const sent = JSON.parse(JSON.stringify(vi.mocked(createBooking).mock.calls[0][0]));
    expect(Object.keys(sent).sort()).toEqual(["client_token", "end_date", "pickup_location", "start_date", "vehicle"]);
  });

  it("shows a conflict from the server and retries with the SAME token, so a retry can never double-book", async () => {
    vi.mocked(createBooking).mockRejectedValueOnce(
      new ApiError("This vehicle is already booked for some of the selected dates.", 409, "http", { detail: ["This vehicle is already booked for some of the selected dates."] }),
    );
    renderAt();
    await ready();
    submit();
    expect(await screen.findByText("This vehicle is already booked for some of the selected dates.")).toBeTruthy();
    expect(screen.queryByTestId("created")).toBeNull();
    submit();
    await waitFor(() => expect(createBooking).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(createBooking).mock.calls.map(([payload]) => payload.client_token);
    expect(first).toBe(second);
  });

  it("labels the server's field errors", async () => {
    vi.mocked(createBooking).mockRejectedValueOnce(new ApiError("x", 400, "http", { start_date: ["Start date cannot be in the past."] }));
    renderAt();
    await ready();
    submit();
    expect(await screen.findByText("Start date: Start date cannot be in the past.")).toBeTruthy();
  });

  it("disables the button while sending, so a double click sends once", async () => {
    let finish: () => void = () => {};
    vi.mocked(createBooking).mockReturnValue(new Promise((resolve) => (finish = () => resolve(makeBooking()))));
    renderAt();
    await ready();
    submit();
    const button = await screen.findByRole("button", { name: /sending your request/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(createBooking).toHaveBeenCalledTimes(1);
    finish();
    await screen.findByTestId("created");
  });
});

describe("BookVehicle: when the vehicle cannot be loaded", () => {
  it("says so for an unknown vehicle", async () => {
    vi.mocked(getVehicle).mockRejectedValue(new ApiError("Not found.", 404));
    renderAt("/book/nope");
    expect(await screen.findByText("We couldn't find that vehicle")).toBeTruthy();
  });

  it("offers a retry after a network failure", async () => {
    vi.mocked(getVehicle).mockRejectedValueOnce(new ApiError("Cannot reach the server.", 0, "network"));
    renderAt();
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await ready()).toBeTruthy();
  });
});
