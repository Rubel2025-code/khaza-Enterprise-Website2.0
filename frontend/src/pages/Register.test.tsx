import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import type { AuthContextValue } from "../context/AuthContext";
import { ApiError } from "../services/apiClient";
import { customer, makeAuth } from "../test/makeAuth";
import Register from "./Register";

afterEach(cleanup);

function renderRegister(auth: AuthContextValue) {
  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={["/register"]}>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/" element={<div>Home page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function fill(overrides: Partial<Record<"name" | "email" | "phone" | "password" | "confirm", string>> = {}) {
  const values = {
    name: "Alice A", email: "alice@example.com", phone: "+880 1711-111111",
    password: "S3cure-pass!", confirm: "S3cure-pass!", ...overrides,
  };
  fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: values.name } });
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: values.email } });
  fireEvent.change(screen.getByLabelText("Phone Number"), { target: { value: values.phone } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: values.password } });
  fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: values.confirm } });
}

const createAccount = () => fireEvent.click(screen.getByRole("button", { name: /create account/i }));

describe("Register page", () => {
  it("validates on the client before calling the server", () => {
    const register = vi.fn();
    renderRegister(makeAuth({ register }));
    createAccount();
    expect(screen.getByText("Please fill in all fields.")).toBeTruthy();

    fill({ confirm: "Different-pass!1" });
    createAccount();
    expect(screen.getByText("Passwords do not match.")).toBeTruthy();

    fill({ password: "short", confirm: "short" });
    createAccount();
    expect(screen.getByText("Password must be at least 8 characters.")).toBeTruthy();

    fill();
    createAccount();
    expect(screen.getByText("Please agree to the terms and conditions.")).toBeTruthy();
    expect(register).not.toHaveBeenCalled();
  });

  it("sends the form to the API in the shape the server expects", () => {
    const register = vi.fn().mockResolvedValue(customer);
    renderRegister(makeAuth({ register }));
    fill();
    fireEvent.click(screen.getByRole("checkbox"));
    createAccount();
    expect(register).toHaveBeenCalledWith({
      email: "alice@example.com",
      full_name: "Alice A",
      phone: "+880 1711-111111",
      password: "S3cure-pass!",
      password_confirm: "S3cure-pass!",
      accepted_terms: true,
    });
  });

  it("shows the server's validation messages with readable labels", async () => {
    const register = vi.fn().mockRejectedValue(
      new ApiError("x", 400, "http", {
        email: ["An account with this email already exists."],
        password: ["This password is too common."],
      }),
    );
    renderRegister(makeAuth({ register }));
    fill();
    fireEvent.click(screen.getByRole("checkbox"));
    createAccount();
    expect(await screen.findByText("Email: An account with this email already exists.")).toBeTruthy();
    expect(screen.getByText("Password: This password is too common.")).toBeTruthy();
  });

  it("continues to the site once registered", () => {
    renderRegister(makeAuth({ status: "authenticated", user: customer }));
    expect(screen.getByText("Home page")).toBeTruthy();
  });
});
