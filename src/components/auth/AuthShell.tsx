import { Link } from "react-router-dom";
import { Leaf } from "lucide-react";
import { useI18n } from "@/i18n/context";

/** Centered card used by the forgot / reset password pages. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-gradient-nature flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center justify-center gap-2 mb-8">
          <div className="w-10 h-10 rounded-xl bg-gradient-hero flex items-center justify-center">
            <Leaf className="w-5 h-5 text-primary-foreground" />
          </div>
          <span className="font-display text-xl font-bold text-foreground">
            {t("common.brand.first")} <span className="text-secondary">{t("common.brand.second")}</span>
          </span>
        </Link>
        <div className="bg-card rounded-2xl shadow-card border border-border p-6 md:p-8">
          <h1 className="font-display text-2xl font-bold text-foreground">{title}</h1>
          <p className="text-muted-foreground mt-1 mb-6">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
