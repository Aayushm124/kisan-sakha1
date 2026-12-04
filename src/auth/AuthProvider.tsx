import { useEffect, useState } from "react";
import { authApi, onSessionChange, refreshSession, type SessionUser } from "@/lib/apiClient";
import { AuthContext } from "./authContext";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onSessionChange(setUser);
    // A returning visitor has a refresh cookie; turn it into a session.
    refreshSession().finally(() => setLoading(false));
    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login: authApi.login, register: authApi.register, logout: authApi.logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
