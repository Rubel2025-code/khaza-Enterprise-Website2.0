import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import type { AuthContextValue } from "../context/AuthContext";
import { ApiError } from "../services/apiClient";
import { admin, customer, makeAuth } from "../test/makeAuth";
import Login from "./Login";

afterEach(cleanup);

function renderLogin(auth: AuthContextValue, entry: string | { pathname: string; state?: unknown } = "/login") {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<div>Home page</div>} />
          <Route path="/account" element={<div>Account page</div>} />
          <Route path="/admin" element={<div>Admin page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function submit(email: string, password: string) {
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
}

describe("Login page", () => {
  it("asks for both fields before calling the server", () => {
    const login = vi.fn();
    renderLogin(makeAuth({ login }));
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(screen.getByText("Please fill in all fields.")).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it("signs in with the typed credentials", () => {
    const login = vi.fn().mockResolvedValue(customer);
    renderLogin(makeAuth({ login }));
    submit(" alice@example.com ", "S3cure-pass!");
    expect(login).toHaveBeenCalledWith("alice@example.com", "S3cure-pass!");
  });

  it("shows the server's message for wrong credentials", async () => {
    const login = vi.fn().mockRejectedValue(new ApiError("Invalid email or password.", 401, "http", { detail: ["Invalid email or password."] }));
    renderLogin(makeAuth({ login }));
    submit("alice@example.com", "wrong");
    expect(await screen.findByText("Invalid email or password.")).toBeTruthy();
  });

  it("explains a network failure and an unexpected error", async () => {
    const login = vi.fn().mockRejectedValueOnce(new ApiError("Cannot reach the server. Check your internet connection and try again.", 0, "network"));
    renderLogin(makeAuth({ login }));
    submit("alice@example.com", "pw");
    expect(await screen.findByText(/Cannot reach the server/)).toBeTruthy();

    login.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText("Something went wrong. Please try again.")).toBeTruthy();
  });

  it("sends a signed-in customer home and an administrator to the dashboard", () => {
    renderLogin(makeAuth({ status: "authenticated", user: customer }));
    expect(screen.getByText("Home page")).toBeTruthy();
    cleanup();
    renderLogin(makeAuth({ status: "authenticated", user: admin }));
    expect(screen.getByText("Admin page")).toBeTruthy();
  });

  it("returns to the page the visitor was trying to reach", () => {
    renderLogin(makeAuth({ status: "authenticated", user: customer }), { pathname: "/login", state: { from: "/account" } });
    expect(screen.getByText("Account page")).toBeTruthy();
  });

  it("ignores an off-site redirect target", () => {
    renderLogin(makeAuth({ status: "authenticated", user: customer }), { pathname: "/login", state: { from: "https://evil.example" } });
    expect(screen.getByText("Home page")).toBeTruthy();
  });
});
