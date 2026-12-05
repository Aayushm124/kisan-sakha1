import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { interpolate, lookup, type Lang, type Vars } from "./core";
import { I18nContext, useI18n, type I18n } from "./context";
import { messages, type MessageKey } from "./messages";
import { errorMessage } from "./serverErrors";
import { setFormatLocale } from "@/lib/format";

const STORAGE_KEY = "kisan:lang";
const LOCALES: Record<Lang, string> = { en: "en-IN", hi: "hi-IN" };

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "hi") return saved;
  } catch {
    // storage blocked: fall through to the browser's language
  }
  return typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("hi") ? "hi" : "en";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  // Dates and numbers outside React (format.ts) follow the language too.
  setFormatLocale(LOCALES[lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // not remembered; still switches for this visit
    }
  }, []);

  const t = useCallback(
    (key: MessageKey, vars?: Vars) =>
      interpolate(lookup(messages[lang], key) ?? lookup(messages.en, key) ?? key, vars),
    [lang],
  );

  const errorText = useCallback(
    (error: unknown) => errorMessage(error, lang, { generic: t("common.errors.generic"), network: t("common.errors.network") }),
    [lang, t],
  );

  const value = useMemo<I18n>(
    () => ({ lang, locale: LOCALES[lang], setLang, t, errorText }),
    [lang, setLang, t, errorText],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Remounts its children when the language changes, so every date and label re-renders. */
export function LanguageBoundary({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  return <Fragment key={lang}>{children}</Fragment>;
}
