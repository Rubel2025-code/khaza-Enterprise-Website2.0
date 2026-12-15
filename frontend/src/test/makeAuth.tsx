import { vi } from "vitest";
import type { AuthContextValue } from "../context/AuthContext";
import type { Me } from "../types/api.types";

export function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: "anonymous",
    user: null,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    setUser: vi.fn(),
    ...overrides,
  };
}

export const customer: Me = {
  id: 1, email: "alice@example.com", full_name: "Alice A", phone: "01711111111", role: "customer",
  created_at: "2026-01-01T00:00:00Z",
};

export const admin: Me = {
  id: 2, email: "boss@example.com", full_name: "Boss", phone: "", role: "admin", created_at: "2026-01-01T00:00:00Z",
};
