import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AuthContext } from "./AuthContext";
import type { AuthContextValue, AuthStatus } from "./AuthContext";
import { api } from "../services/api";
import * as authService from "../services/authService";
import type { Me, RegisterPayload } from "../types/api.types";

interface AuthState {
  status: AuthStatus;
  user: Me | null;
}

const ANONYMOUS: AuthState = { status: "anonymous", user: null };

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading", user: null });
  // Bumped by every explicit sign-in/out, so a slow start-up check can never overwrite a newer result.
  const version = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const startedAt = version.current;
    const apply = (next: AuthState) => {
      if (!cancelled && version.current === startedAt) setState(next);
    };

    // The API client calls this when a refresh fails mid-session: show the logged-out UI.
    api.onAuthLost(() => setState(ANONYMOUS));
    authService.bootstrapSession().then(
      (user) => apply(user ? { status: "authenticated", user } : ANONYMOUS),
      () => apply(ANONYMOUS),
    );
    return () => {
      cancelled = true;
      api.onAuthLost(null);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const user = await authService.login(email, password);
    version.current += 1;
    setState({ status: "authenticated", user });
    return user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const user = await authService.register(payload);
    version.current += 1;
    setState({ status: "authenticated", user });
    return user;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout(); // never throws
    version.current += 1;
    setState(ANONYMOUS);
  }, []);

  const setUser = useCallback((user: Me) => {
    version.current += 1;
    setState({ status: "authenticated", user });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, register, logout, setUser }),
    [state, login, register, logout, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
