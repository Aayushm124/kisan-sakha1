import { Languages } from "lucide-react";
import { LANGS } from "@/i18n/core";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/utils";

/** Two-button EN / हिन्दी toggle. */
export function LanguageSwitch({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t("common.nav.language")} className={cn("inline-flex items-center gap-1 rounded-lg border border-border p-0.5", className)}>
      <Languages className="w-4 h-4 text-muted-foreground mx-1" aria-hidden />
      {LANGS.map((option) => (
        <button
          key={option.code}
          type="button"
          lang={option.code}
          onClick={() => setLang(option.code)}
          aria-pressed={lang === option.code}
          className={cn(
            "px-2 py-1 text-xs font-semibold rounded-md transition-colors",
            lang === option.code ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
