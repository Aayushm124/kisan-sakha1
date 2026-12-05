import { useState, useEffect } from "react";
import { nextPath } from "@/lib/authRedirect";
import { motion, AnimatePresence } from "framer-motion";
import { Leaf, ArrowLeft } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";
import { RoleSelection } from "@/components/auth/RoleSelection";
import { AuthForm } from "@/components/auth/AuthForm";

export type UserRole = "farmer" | "consumer";

export default function Auth() {
  const navigate = useNavigate();
  const { user, loading: isLoading } = useSession();
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const { t } = useI18n();

  // Already signed in (or just signed in): go where the visitor was heading.
  useEffect(() => {
    if (user) navigate(nextPath(), { replace: true });
  }, [user, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-muted/30 to-background flex flex-col">
      {/* Header */}
      <header className="p-6">
        <Link to="/" className="flex items-center gap-2 w-fit">
          <div className="w-10 h-10 rounded-xl bg-gradient-hero flex items-center justify-center shadow-soft">
            <Leaf className="w-5 h-5 text-primary-foreground" />
          </div>
          <span className="font-display text-xl font-bold text-foreground">
            {t("common.brand.first")} <span className="text-secondary">{t("common.brand.second")}</span>
          </span>
        </Link>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-6">
        <AnimatePresence mode="wait">
          {!selectedRole ? (
            <RoleSelection onSelectRole={setSelectedRole} />
          ) : (
            <motion.div
              key="auth-form"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="w-full max-w-md"
            >
              <Button
                variant="ghost"
                onClick={() => setSelectedRole(null)}
                className="mb-6 gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                {t("auth.roles.back")}
              </Button>
              <AuthForm role={selectedRole} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}