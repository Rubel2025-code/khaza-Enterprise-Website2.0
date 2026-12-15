import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AuthProvider from "./AuthProvider";
import { useAuth } from "./useAuth";
import { api } from "../services/api";
import * as authService from "../services/authService";
import { customer } from "../test/makeAuth";
import type { Me } from "../types/api.types";

vi.mock("../services/authService", () => ({
  bootstrapSession: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("../services/api", () => ({ api: { onAuthLost: vi.fn() } }));

function Probe() {
  const { status, user, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="email">{user?.email ?? "none"}</span>
      <button onClick={() => void login("alice@example.com", "pw")}>login</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

const status = () => screen.getByTestId("status").textContent;
const mount = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );

beforeEach(() => {
  vi.mocked(authService.logout).mockResolvedValue(undefined);
  vi.mocked(authService.login).mockResolvedValue(customer);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AuthProvider", () => {
  it("starts in 'loading' and becomes authenticated when a session exists", async () => {
    vi.mocked(authService.bootstrapSession).mockResolvedValue(customer);
    mount();
    expect(status()).toBe("loading");
    await waitFor(() => expect(status()).toBe("authenticated"));
    expect(screen.getByTestId("email").textContent).toBe("alice@example.com");
  });

  it("becomes anonymous when there is no session", async () => {
    vi.mocked(authService.bootstrapSession).mockResolvedValue(null);
    mount();
    await waitFor(() => expect(status()).toBe("anonymous"));
  });

  it("becomes anonymous (instead of crashing) when the start-up check fails", async () => {
    vi.mocked(authService.bootstrapSession).mockRejectedValue(new Error("boom"));
    mount();
    await waitFor(() => expect(status()).toBe("anonymous"));
  });

  it("logs in and out", async () => {
    vi.mocked(authService.bootstrapSession).mockResolvedValue(null);
    mount();
    await waitFor(() => expect(status()).toBe("anonymous"));

    fireEvent.click(screen.getByText("login"));
    await waitFor(() => expect(status()).toBe("authenticated"));
    expect(authService.login).toHaveBeenCalledWith("alice@example.com", "pw");

    fireEvent.click(screen.getByText("logout"));
    await waitFor(() => expect(status()).toBe("anonymous"));
    expect(authService.logout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("email").textContent).toBe("none");
  });

  it("shows the logged-out UI when the API client reports a lost session", async () => {
    vi.mocked(authService.bootstrapSession).mockResolvedValue(customer);
    mount();
    await waitFor(() => expect(status()).toBe("authenticated"));
    const handler = vi.mocked(api.onAuthLost).mock.calls.map(([fn]) => fn).find((fn) => typeof fn === "function");
    expect(handler).toBeTypeOf("function");
    act(() => handler?.());
    expect(status()).toBe("anonymous");
  });

  it("does not let a slow start-up check overwrite a newer sign-in", async () => {
    let finishBootstrap: (user: Me | null) => void = () => {};
    vi.mocked(authService.bootstrapSession).mockReturnValue(new Promise<Me | null>((resolve) => (finishBootstrap = resolve)));
    mount();
    fireEvent.click(screen.getByText("login"));
    await waitFor(() => expect(status()).toBe("authenticated"));
    await act(async () => finishBootstrap(null)); // the old check now reports "no session"
    expect(status()).toBe("authenticated");
  });
});
