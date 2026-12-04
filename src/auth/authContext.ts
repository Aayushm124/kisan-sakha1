import { createContext, useContext } from "react";
import type { authApi, SessionUser } from "@/lib/apiClient";

export interface AuthContextValue {
  user: SessionUser | null;
  /** True until the first session check (refresh cookie) has finished. */
  loading: boolean;
  login: typeof authApi.login;
  register: typeof authApi.register;
  logout: typeof authApi.logout;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}
