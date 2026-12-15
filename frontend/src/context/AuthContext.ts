import { createContext } from "react";
import type { Me, RegisterPayload, User } from "../types/api.types";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export interface AuthContextValue {
  /** "loading" only while the page checks for an existing session on first load. */
  status: AuthStatus;
  user: Me | null;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
  /** Replace the stored user, e.g. after the profile was edited. */
  setUser: (user: Me) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
