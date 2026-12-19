"use client";
import { createContext, useContext } from "react";
import type { Dict, Locale } from ".";

const I18nContext = createContext<{ t: Dict; locale: Locale } | null>(null);

export function I18nProvider({ t, locale, children }: { t: Dict; locale: Locale; children: React.ReactNode }) {
  return <I18nContext.Provider value={{ t, locale }}>{children}</I18nContext.Provider>;
}

export function useT() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useT must be used within I18nProvider");
  return ctx;
}
