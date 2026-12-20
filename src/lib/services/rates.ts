import "server-only";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num } from "@/lib/money";

/** Rate to convert 1 unit of `currency` into the company's base currency on `date`. */
export async function getRate(tx: Tx, companyId: string, base: string, currency: string, date: string) {
  if (currency === base) return 1;
  const [row] = await tx
    .select({ rate: schema.exchangeRates.rate })
    .from(schema.exchangeRates)
    .where(
      and(
        eq(schema.exchangeRates.companyId, companyId),
        eq(schema.exchangeRates.currency, currency),
        lte(schema.exchangeRates.date, date),
      ),
    )
    .orderBy(desc(schema.exchangeRates.date))
    .limit(1);
  if (!row) throw new AppError("finance.rateMissing", currency);
  return num(row.rate);
}

export async function latestRates(tx: Tx, companyId: string) {
  const res = await tx.execute<{ currency: string; rate: string; date: string; source: string }>(sql`
    select distinct on (currency) currency, rate, date::text as date, source
    from exchange_rates where company_id = ${companyId}
    order by currency, date desc`);
  return res.rows;
}

export async function upsertRate(tx: Tx, companyId: string, currency: string, rate: number, date: string, source = "manual") {
  await tx
    .insert(schema.exchangeRates)
    .values({ companyId, currency, rate: rate.toFixed(12), date, source })
    .onConflictDoUpdate({
      target: [schema.exchangeRates.companyId, schema.exchangeRates.currency, schema.exchangeRates.date],
      set: { rate: rate.toFixed(12), source },
    });
}

/**
 * CBU rates re-expressed in the company's base currency: for a UZS company they are
 * used as-is, for any other base they become cross rates (X→base = X→UZS / base→UZS)
 * and UZS itself is added (1 / base→UZS).
 */
export function crossRates(cbu: { currency: string; rate: number; date: string }[], base: string) {
  if (base === "UZS") return cbu;
  const b = cbu.find((r) => r.currency === base);
  if (!b) return [];
  return [
    { currency: "UZS", rate: 1 / b.rate, date: b.date },
    ...cbu.filter((r) => r.currency !== base).map((r) => ({ currency: r.currency, rate: r.rate / b.rate, date: r.date })),
  ];
}

/** Official rates of the Central Bank of Uzbekistan (base UZS). */
export async function fetchCbuRates(currencies: string[]): Promise<{ currency: string; rate: number; date: string }[]> {
  const res = await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/", { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`CBU HTTP ${res.status}`);
  const data = (await res.json()) as { Ccy: string; Rate: string; Nominal: string; Date: string }[];
  return data
    .filter((r) => currencies.includes(r.Ccy))
    .map((r) => {
      const [d, m, y] = r.Date.split(".");
      return { currency: r.Ccy, rate: Number(r.Rate) / Number(r.Nominal || 1), date: `${y}-${m}-${d}` };
    });
}
