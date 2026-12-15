import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Home from "./Home";

afterEach(cleanup);

function Rent() {
  const location = useLocation();
  return <div data-testid="rent">{`${location.pathname}${location.search}`}</div>;
}

function renderHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/rent" element={<Rent />} />
      </Routes>
    </MemoryRouter>,
  );
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const search = () => fireEvent.click(screen.getByRole("button", { name: /search cars/i }));
const destination = () => new URL(screen.getByTestId("rent").textContent ?? "", "http://x");

describe("Home: Book Your Ride", () => {
  it("opens the catalogue when no details are filled in", () => {
    renderHome();
    search();
    expect(screen.getByTestId("rent").textContent).toBe("/rent");
  });

  it("carries every detail to the catalogue", () => {
    renderHome();
    type("Pick-up Location", "Hazrat Shahjalal Airport");
    type("Drop-off Location", "Gulshan");
    type("Start Date", "2099-01-10");
    type("Pick-up Time", "09:30");
    type("End Date", "2099-01-12");
    type("Drop-off Time", "18:00");
    search();
    const url = destination();
    expect(url.pathname).toBe("/rent");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      pickup: "Hazrat Shahjalal Airport", dropoff: "Gulshan", pickup_time: "09:30", dropoff_time: "18:00",
      start_date: "2099-01-10", end_date: "2099-01-12",
    });
  });

  it("stays on the page and explains when only one date is given", () => {
    renderHome();
    type("Start Date", "2099-01-10");
    search();
    expect(screen.getByText("Choose both a start date and an end date to check availability.")).toBeTruthy();
    expect(screen.queryByTestId("rent")).toBeNull();
  });

  it("stays on the page when the end date is before the start date", () => {
    renderHome();
    type("Start Date", "2099-01-12");
    type("End Date", "2099-01-10");
    search();
    expect(screen.getByText("The end date cannot be before the start date.")).toBeTruthy();
    expect(screen.queryByTestId("rent")).toBeNull();
  });

  it("clears the message as soon as the visitor edits a field", () => {
    renderHome();
    type("Start Date", "2099-01-10");
    search();
    expect(screen.getByRole("alert")).toBeTruthy();
    type("End Date", "2099-01-12");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
