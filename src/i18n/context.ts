import { createContext, useContext } from "react";
import type { Lang, Vars } from "./core";
import type { MessageKey } from "./messages";

export interface I18n {
  lang: Lang;
  /** An error from the API or the network, worded in the site language. */
  errorText: (error: unknown) => string;
  /** BCP 47 locale for dates and numbers. */
  locale: string;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: Vars) => string;
}

export const I18nContext = createContext<I18n | null>(null);

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <LanguageProvider>");
  return value;
}
