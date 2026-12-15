import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import type { AuthContextValue } from "../context/AuthContext";
import { admin, customer, makeAuth } from "../test/makeAuth";
import AdminRoute from "./AdminRoute";
import ProtectedRoute from "./ProtectedRoute";

afterEach(cleanup);

function LoginProbe() {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return <div>Login page, from: {from}</div>;
}

function renderAt(path: string, auth: AuthContextValue) {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LoginProbe />} />
          <Route path="/account" element={<ProtectedRoute><div>Account area</div></ProtectedRoute>} />
          <Route path="/admin" element={<AdminRoute><div>Admin area</div></AdminRoute>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("ProtectedRoute", () => {
  it("shows a loader while the session is being checked", () => {
    renderAt("/account", makeAuth({ status: "loading" }));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("Account area")).toBeNull();
  });

  it("sends visitors to /login and remembers where they were going", () => {
    renderAt("/account?tab=bookings", makeAuth({ status: "anonymous" }));
    expect(screen.getByText("Login page, from: /account?tab=bookings")).toBeTruthy();
    expect(screen.queryByText("Account area")).toBeNull();
  });

  it("lets any signed-in user through", () => {
    renderAt("/account", makeAuth({ status: "authenticated", user: customer }));
    expect(screen.getByText("Account area")).toBeTruthy();
  });
});

describe("AdminRoute", () => {
  it("shows a loader while the session is being checked", () => {
    renderAt("/admin", makeAuth({ status: "loading" }));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("Admin area")).toBeNull();
  });

  it("sends visitors to /login", () => {
    renderAt("/admin", makeAuth({ status: "anonymous" }));
    expect(screen.getByText("Login page, from: /admin")).toBeTruthy();
  });

  it("refuses customers with an access-denied page", () => {
    renderAt("/admin", makeAuth({ status: "authenticated", user: customer }));
    expect(screen.getByText("Access denied")).toBeTruthy();
    expect(screen.queryByText("Admin area")).toBeNull();
  });

  it("admits administrators", () => {
    renderAt("/admin", makeAuth({ status: "authenticated", user: admin }));
    expect(screen.getByText("Admin area")).toBeTruthy();
  });
});
