import { en, type Dict } from "./en";
import { ru } from "./ru";
import { uz } from "./uz";

export const LOCALES = ["uz", "ru", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "uz";
export const LOCALE_COOKIE = "kx_locale";
export const LOCALE_NAMES: Record<Locale, string> = { uz: "O'zbekcha", ru: "Русский", en: "English" };

const DICTS: Record<Locale, Dict> = { uz, ru, en };

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);
export const getDict = (locale: Locale): Dict => DICTS[locale] ?? DICTS[DEFAULT_LOCALE];

/** "Trial: {days} days left" + {days: 3} */
export function fmt(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

export type { Dict };
