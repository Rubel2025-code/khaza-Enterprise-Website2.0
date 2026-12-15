import type { AuthResponse, Me, RegisterPayload, UpdateMePayload, User } from "../types/api.types";
import { api } from "./api";

// Cookie-authenticated endpoints need this header (it makes cross-site forgery impossible).
const AJAX = { "X-Requested-With": "XMLHttpRequest" };

export async function login(email: string, password: string): Promise<User> {
  const data = await api.post<AuthResponse>("/auth/login/", { email, password }, { auth: false });
  api.setAccessToken(data.access);
  return data.user;
}

export async function register(payload: RegisterPayload): Promise<User> {
  const data = await api.post<AuthResponse>("/auth/register/", payload, { auth: false });
  api.setAccessToken(data.access);
  return data.user;
}

/** Never throws: whatever the server says, this browser ends up logged out. */
export async function logout(): Promise<void> {
  try {
    await api.post("/auth/logout/", undefined, { auth: false, headers: AJAX });
  } catch {
    // an unreachable server must not trap the user in a logged-in-looking UI
  } finally {
    api.setAccessToken(null);
  }
}

export function me(): Promise<Me> {
  return api.get<Me>("/auth/me/");
}

export function updateMe(payload: UpdateMePayload): Promise<Me> {
  return api.patch<Me>("/auth/me/", payload);
}

/** Changing the password signs out every other session and returns fresh tokens for this one. */
export async function changePassword(oldPassword: string, newPassword: string): Promise<User> {
  const data = await api.post<AuthResponse>("/auth/change-password/", {
    old_password: oldPassword,
    new_password: newPassword,
  });
  api.setAccessToken(data.access);
  return data.user;
}

/** On page load: trade the refresh cookie for an access token and fetch the user. null = logged out. */
export async function bootstrapSession(): Promise<Me | null> {
  const token = await api.refresh();
  if (!token) return null;
  return me();
}
