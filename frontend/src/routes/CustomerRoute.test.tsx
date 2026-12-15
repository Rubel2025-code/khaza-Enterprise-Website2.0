import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import type { AuthContextValue } from "../context/AuthContext";
import { admin, customer, makeAuth } from "../test/makeAuth";
import CustomerRoute from "./CustomerRoute";

afterEach(cleanup);

function LoginProbe() {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return <div>Login page, from: {from}</div>;
}

function renderAt(path: string, auth: AuthContextValue) {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginProbe />} />
          <Route path="/account/bookings" element={<CustomerRoute><div>My bookings area</div></CustomerRoute>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("CustomerRoute", () => {
  it("shows a loader while the session is being checked", () => {
    renderAt("/account/bookings", makeAuth({ status: "loading" }));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("My bookings area")).toBeNull();
  });
  it("sends visitors to /login and remembers the page", () => {
    renderAt("/account/bookings", makeAuth({ status: "anonymous" }));
    expect(screen.getByText("Login page, from: /account/bookings")).toBeTruthy();
  });
  it("lets customers in", () => {
    renderAt("/account/bookings", makeAuth({ status: "authenticated", user: customer }));
    expect(screen.getByText("My bookings area")).toBeTruthy();
  });
  it("tells administrators these pages are for customers", () => {
    renderAt("/account/bookings", makeAuth({ status: "authenticated", user: admin }));
    expect(screen.getByText("Customer accounts only")).toBeTruthy();
    expect(screen.queryByText("My bookings area")).toBeNull();
  });
});
