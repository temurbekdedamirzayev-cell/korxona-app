/**
 * Money helpers. Postgres `numeric` arrives as string; all arithmetic is done in
 * integer minor units (×100 / ×1000) to avoid binary floating point drift.
 */
export const num = (v: string | number | null | undefined) => (v == null || v === "" ? 0 : Number(v));

export const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
export const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;
export const round4 = (v: number) => Math.round((v + Number.EPSILON) * 10000) / 10000;

/** a × b rounded to 2 decimals */
export const mul2 = (a: number, b: number) => round2(a * b);

export const toDb = (v: number, scale = 2) => v.toFixed(scale);

const LOCALE_MAP: Record<string, string> = { uz: "uz-UZ", ru: "ru-RU", en: "en-US" };

export function formatMoney(value: string | number, currency = "UZS", locale = "uz") {
  const v = num(value);
  const fractionDigits = currency === "UZS" ? 0 : 2;
  const formatted = new Intl.NumberFormat(LOCALE_MAP[locale] ?? "en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(v);
  return `${formatted} ${CURRENCY_SYMBOL[currency] ?? currency}`;
}

/** Exchange rates: 4 decimals for normal rates, 6 significant digits for tiny ones (1 UZS in USD). */
export function formatRate(value: string | number, locale = "uz") {
  const v = num(value);
  const opts: Intl.NumberFormatOptions = Math.abs(v) >= 1 ? { maximumFractionDigits: 4 } : { maximumSignificantDigits: 6 };
  return new Intl.NumberFormat(LOCALE_MAP[locale] ?? "en-US", opts).format(v);
}

export function formatNumber(value: string | number, locale = "uz", digits = 3) {
  return new Intl.NumberFormat(LOCALE_MAP[locale] ?? "en-US", { maximumFractionDigits: digits }).format(num(value));
}

export function formatCompact(value: number, locale = "uz") {
  return new Intl.NumberFormat(LOCALE_MAP[locale] ?? "en-US", { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

export const CURRENCY_SYMBOL: Record<string, string> = {
  UZS: "so'm",
  USD: "$",
  EUR: "€",
  RUB: "₽",
  KZT: "₸",
  CNY: "¥",
  GBP: "£",
  TRY: "₺",
  AED: "AED",
};

export const CURRENCIES = Object.keys(CURRENCY_SYMBOL);
