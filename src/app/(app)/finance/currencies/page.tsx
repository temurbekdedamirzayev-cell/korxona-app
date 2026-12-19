import { desc, eq } from "drizzle-orm";
import { RefreshCw } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatNumber, CURRENCY_SYMBOL } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { latestRates } from "@/lib/services/rates";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { RateDialog } from "../forms";
import { fetchCbuRatesAction } from "../actions";

export default async function CurrenciesPage() {
  const ctx = await requirePagePermission("finance.view");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    latest: await latestRates(tx, ctx.companyId),
    history: await tx.select().from(schema.exchangeRates).where(eq(schema.exchangeRates.companyId, ctx.companyId)).orderBy(desc(schema.exchangeRates.date), schema.exchangeRates.currency).limit(60),
  }));
  const manage = ctx.permissions.has("finance.manage") && !ctx.readOnly;
  return (
    <>
      <PageHeader title={t.nav.currencies} description={`${t.finance.baseCurrency}: ${ctx.baseCurrency} · ${t.finance.rateHint}`}>
        {manage && ctx.baseCurrency === "UZS" && (
          <ActionButton action={fetchCbuRatesAction} fields={{}} variant="outline" size="default"><RefreshCw />{t.finance.fetchCbu}</ActionButton>
        )}
        {manage && <RateDialog baseCurrency={ctx.baseCurrency} today={todayISO(ctx.company.timezone)} />}
      </PageHeader>
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.latest.map((r) => (
          <Card key={r.currency} className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">{r.currency} <span className="text-muted-foreground">{CURRENCY_SYMBOL[r.currency]}</span></span>
              <Badge variant="secondary">{r.source}</Badge>
            </div>
            <div className="mt-3 text-2xl font-semibold tabular">{formatNumber(r.rate, locale, 4)}</div>
            <div className="text-xs text-muted-foreground">{r.date}</div>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle>{t.finance.rateHistory}</CardTitle></CardHeader>
        <CardContent className="px-0">
          {data.history.length === 0 ? <EmptyState title={t.common.noData} /> : (
            <Table>
              <THead><TR><TH>{t.common.date}</TH><TH>{t.common.currency}</TH><TH className="text-right">{t.common.rate}</TH><TH>{t.finance.source}</TH></TR></THead>
              <TBody>
                {data.history.map((r) => (
                  <TR key={r.id}><TD className="tabular">{r.date}</TD><TD>{r.currency}</TD><TD className="text-right tabular">{formatNumber(r.rate, locale, 4)}</TD><TD className="text-muted-foreground">{r.source}</TD></TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
