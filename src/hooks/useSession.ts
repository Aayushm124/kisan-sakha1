import { useAuth } from "@/auth/authContext";

/** The signed-in user (or null) and whether the first session check is still running. */
export function useSession() {
  const { user, loading } = useAuth();
  return { user, loading };
}
