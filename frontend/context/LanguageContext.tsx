"use client";

import React, { createContext, useContext, useState } from "react";
import { UI_COPY, type SupportedLocale } from "@/lib/i18n";

interface LanguageContextValue {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  t: (typeof UI_COPY)["en"] | (typeof UI_COPY)["hi"];
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<SupportedLocale>("en");
  const t = UI_COPY[locale];

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      locale: "en",
      setLocale: () => {},
      t: UI_COPY.en,
    };
  }
  return ctx;
}
