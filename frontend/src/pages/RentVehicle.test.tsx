import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ApiError } from "../services/apiClient";
import { getVehicle, listVehicles } from "../services/vehicleService";
import { makeVehicle, page } from "../test/fixtures";
import RentVehicle from "./RentVehicle";

vi.mock("../services/vehicleService", () => ({ listVehicles: vi.fn(), getVehicle: vi.fn() }));

const axio = makeVehicle({ id: 1, slug: "toyota-axio", model: "Axio" });
const prado = makeVehicle({ id: 2, slug: "toyota-prado", model: "Prado", category: "SUV", is_featured: true });

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="search">{location.search}</div>;
}

function BookingProbe() {
  const location = useLocation();
  return <div data-testid="booked">{`${location.pathname}${location.search}`}</div>;
}

function renderAt(url = "/rent") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/rent" element={<><RentVehicle /><LocationProbe /></>} />
        <Route path="/book/:slug" element={<BookingProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const lastFilters = () => vi.mocked(listVehicles).mock.calls.filter(([filters]) => !filters?.is_featured).at(-1)?.[0];

beforeEach(() => {
  vi.mocked(listVehicles).mockImplementation(async (filters) => page(filters?.is_featured ? [prado] : [axio, prado]));
  vi.mocked(getVehicle).mockResolvedValue(axio);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RentVehicle (catalogue)", () => {
  it("shows a loading placeholder, then the vehicles from the API", async () => {
    renderAt();
    expect(screen.getByRole("status", { name: "Loading vehicles" })).toBeTruthy();
    expect((await screen.findAllByText("Axio")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("status", { name: "Loading vehicles" })).toBeNull();
    expect(screen.getByText("2 vehicles")).toBeTruthy();
    expect(screen.getByText("Highlights")).toBeTruthy(); // Prado is featured
  });

  it("explains a failure and lets the visitor retry", async () => {
    vi.mocked(listVehicles).mockRejectedValueOnce(new ApiError("Cannot reach the server. Check your internet connection and try again.", 0, "network"));
    renderAt();
    expect(await screen.findByText(/Cannot reach the server/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect((await screen.findAllByText("Axio")).length).toBeGreaterThan(0);
  });

  it("shows an empty state with a way back", async () => {
    vi.mocked(listVehicles).mockImplementation(async () => page([]));
    renderAt("/rent?search=zzz");
    expect(await screen.findByText("No vehicles match your search.")).toBeTruthy();
    // "Clear filters" is offered both in the filter bar and in the empty state: either one resets everything
    fireEvent.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    await waitFor(() => expect(screen.getByTestId("search").textContent).toBe(""));
  });

  it("filters by category through the API and records it in the address", async () => {
    renderAt();
    await screen.findAllByText("Axio");
    fireEvent.click(screen.getByRole("button", { name: "SUV" }));
    await waitFor(() => expect(lastFilters()).toMatchObject({ category: "SUV" }));
    expect(screen.getByTestId("search").textContent).toBe("?category=SUV");
  });

  it("applies gearbox and fuel filters", async () => {
    renderAt();
    await screen.findAllByText("Axio");
    fireEvent.change(screen.getByLabelText("Gearbox"), { target: { value: "Manual" } });
    fireEvent.change(screen.getByLabelText("Fuel"), { target: { value: "Diesel" } });
    await waitFor(() => expect(lastFilters()).toMatchObject({ transmission: "Manual", fuel_type: "Diesel" }));
  });

  it("searches after a short pause in typing", async () => {
    renderAt();
    await screen.findAllByText("Axio");
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "axio" } });
    await waitFor(() => expect(lastFilters()).toMatchObject({ search: "axio" }), { timeout: 2000 });
    expect(screen.getByTestId("search").textContent).toBe("?search=axio");
  });

  it("starts from the filters in the address (e.g. coming from the home page)", async () => {
    renderAt("/rent?category=SUV&start_date=2099-01-10&end_date=2099-01-12&pickup=Dhaka");
    await screen.findAllByText("Axio");
    expect(lastFilters()).toMatchObject({ category: "SUV", start_date: "2099-01-10", end_date: "2099-01-12" });
    expect((screen.getByLabelText("Available from") as HTMLInputElement).value).toBe("2099-01-10");
  });

  it("keeps unrelated address values, such as pick-up details, when filters change", async () => {
    renderAt("/rent?pickup=Dhaka");
    await screen.findAllByText("Axio");
    fireEvent.click(screen.getByRole("button", { name: "SUV" }));
    await waitFor(() => expect(screen.getByTestId("search").textContent).toContain("category=SUV"));
    expect(screen.getByTestId("search").textContent).toContain("pickup=Dhaka");
  });

  it("does not send an impossible date range; it explains instead", async () => {
    renderAt("/rent?start_date=2099-01-12&end_date=2099-01-10");
    await screen.findAllByText("Axio");
    expect(screen.getByText("The end date cannot be before the start date.")).toBeTruthy();
    expect(lastFilters()?.start_date).toBeUndefined();
  });

  it("says so when nothing is free on the chosen dates", async () => {
    vi.mocked(listVehicles).mockImplementation(async () => page([]));
    renderAt("/rent?start_date=2099-01-10&end_date=2099-01-12");
    expect(await screen.findByText("No vehicles are available for those dates.")).toBeTruthy();
  });

  it("marks unavailable vehicles", async () => {
    // The page makes two list requests (the grid and "Highlights"); only the grid should contain this vehicle.
    vi.mocked(listVehicles).mockImplementation(async (filters) =>
      page(filters?.is_featured ? [] : [makeVehicle({ is_available: false })]),
    );
    renderAt();
    expect(await screen.findByText("Currently unavailable")).toBeTruthy();
  });

  it("loads the full description when a vehicle is opened", async () => {
    renderAt();
    fireEvent.click((await screen.findAllByText("Axio"))[0]);
    expect(await screen.findByText("A comfortable hybrid sedan.")).toBeTruthy();
    expect(getVehicle).toHaveBeenCalledWith("toyota-axio", expect.anything());
    expect(screen.getByText("Air conditioning")).toBeTruthy();
  });

  it("copes with the description failing to load", async () => {
    vi.mocked(getVehicle).mockRejectedValue(new ApiError("Something went wrong on our side.", 500));
    renderAt();
    fireEvent.click((await screen.findAllByText("Axio"))[0]);
    expect(await screen.findByText("The full description couldn't be loaded right now.")).toBeTruthy();
  });

  it("sends Book Now to the booking page, keeping the dates and pick-up details but not the catalogue filters", async () => {
    renderAt("/rent?start_date=2099-01-10&end_date=2099-01-12&pickup=Dhaka&category=Sedan&search=axio");
    fireEvent.click((await screen.findAllByText("Axio"))[0]);
    fireEvent.click(await screen.findByRole("button", { name: "BOOK NOW" }));
    const where = screen.getByTestId("booked").textContent ?? "";
    expect(where.startsWith("/book/toyota-axio?")).toBe(true);
    expect(Object.fromEntries(new URLSearchParams(where.split("?")[1]))).toEqual({
      start_date: "2099-01-10", end_date: "2099-01-12", pickup: "Dhaka",
    });
  });

  it("goes to the booking page without extra details when none were entered", async () => {
    renderAt();
    fireEvent.click((await screen.findAllByText("Axio"))[0]);
    fireEvent.click(await screen.findByRole("button", { name: "BOOK NOW" }));
    expect(screen.getByTestId("booked").textContent).toBe("/book/toyota-axio");
  });

  it("does not let visitors book an unavailable vehicle, even after its details have loaded", async () => {
    const switchedOff = makeVehicle({ is_available: false });
    vi.mocked(listVehicles).mockImplementation(async (filters) => page(filters?.is_featured ? [] : [switchedOff]));
    vi.mocked(getVehicle).mockResolvedValue(switchedOff); // the details request describes the same vehicle
    renderAt();
    fireEvent.click((await screen.findAllByText("Axio"))[0]);
    await screen.findByText("A comfortable hybrid sedan."); // wait until the details have arrived and been merged in
    const button = screen.getByRole("button", { name: "UNAVAILABLE" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
