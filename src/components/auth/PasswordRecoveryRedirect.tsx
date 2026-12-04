import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

/**
 * If Supabase sends a reset link to the site's home page (it does when the
 * /reset-password address isn't on the project's allowed list), still take the
 * user to the page where they can set a new password.
 */
export function PasswordRecoveryRedirect() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && location.pathname !== "/reset-password") {
        navigate("/reset-password", { replace: true });
      }
    });
    return () => data.subscription.unsubscribe();
  }, [navigate, location.pathname]);

  return null;
}
