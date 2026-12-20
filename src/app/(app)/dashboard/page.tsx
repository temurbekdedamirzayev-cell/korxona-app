import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import {
  TrendingUp, TrendingDown, Gem, Wallet, Landmark, ArrowDownLeft, ArrowUpRight, ShoppingCart, AlertTriangle, Factory,
} from "lucide-react";
import { schema, withTenant, type Tx } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber } from "@/lib/money";
import {
  debtTotals, lowStock, moneyPosition, previousRange, productionSeries, profitAndLoss, revenueExpenseSeries, topProducts,
} from "@/lib/services/reports";
import { PageHeader, EmptyState } from "@/components/page-header";
import { PeriodTabs, resolvePeriod } from "@/components/period-tabs";
import { Kpi } from "@/components/kpi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DonutChart, HBarChart, RevenueExpenseChart } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TR } from "@/components/ui/table";
import { addDaysISO, todayISO } from "@/lib/utils";

const change = (a: number, b: number) => (b === 0 ? null : ((a - b) / Math.abs(b)) * 100);

export default async function DashboardPage(props: PageProps<"/dashboard">) {
  const ctx = await requirePagePermission("dashboard.view");
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const period = resolvePeriod(sp.p, ctx.company.timezone);
  const range = { from: period.from, to: period.to };
  const granularity = period.key === "year" ? "month" : "day";
  const base = ctx.baseCurrency;

  // independent read-only widgets: one short RLS-scoped transaction each, run in parallel
  const q = <T,>(fn: (tx: Tx) => Promise<T>) => withTenant(ctx.companyId, fn);
  const data = await (async () => {
    const [pnl, prev, series, money, debts, top, low, prod, recent] = await Promise.all([
      q((tx) => profitAndLoss(tx, ctx.companyId, range)),
      q((tx) => profitAndLoss(tx, ctx.companyId, previousRange(range))),
      q((tx) => revenueExpenseSeries(tx, ctx.companyId, period.key === "today" ? { from: addDaysISO(range.to, -6), to: range.to } : range, granularity)),
      q((tx) => moneyPosition(tx, ctx.companyId, base, todayISO(ctx.company.timezone))),
      q((tx) => debtTotals(tx, ctx.companyId)),
      q((tx) => topProducts(tx, ctx.companyId, range)),
      q((tx) => lowStock(tx, ctx.companyId)),
      q((tx) => productionSeries(tx, ctx.companyId, range)),
      q((tx) => tx
        .select({ t: schema.transactions, category: schema.categories.name, color: schema.categories.color, account: schema.accounts.name })
        .from(schema.transactions)
        .leftJoin(schema.categories, eq(schema.categories.id, schema.transactions.categoryId))
        .innerJoin(schema.accounts, eq(schema.accounts.id, schema.transactions.accountId))
        .where(eq(schema.transactions.companyId, ctx.companyId))
        .orderBy(desc(schema.transactions.date), desc(schema.transactions.createdAt))
        .limit(8)),
    ]);
    return { pnl, prev, series, money, debts, top, low, prod, recent };
  })();

  const m = (v: number | string, c = base) => formatMoney(v, c, locale);
  const dateFmt = new Intl.DateTimeFormat(locale === "en" ? "en-US" : locale === "ru" ? "ru-RU" : "uz-UZ", granularity === "month" ? { month: "short" } : { day: "2-digit", month: "short" });
  const chartData = data.series.map((s) => ({ ...s, label: dateFmt.format(new Date(s.bucket + "T00:00:00")) }));
  const expensePie = [
    ...(data.pnl.cogs > 0 ? [{ name: t.reports.cogs, value: data.pnl.cogs, color: "var(--chart-5)" }] : []),
    ...(data.pnl.productionLoss + data.pnl.defectLoss - data.pnl.recoveries > 0
      ? [{ name: t.reports.lossesNet, value: data.pnl.productionLoss + data.pnl.defectLoss - data.pnl.recoveries, color: "var(--chart-4)" }]
      : []),
    ...(data.pnl.payroll > 0 ? [{ name: t.reports.payrollExpenses, value: data.pnl.payroll, color: "var(--chart-3)" }] : []),
    ...data.pnl.expenseByCat.map((c) => ({ name: c.name ?? t.reports.uncategorized, value: c.total, color: c.color })),
  ].slice(0, 8);

  return (
    <>
      <PageHeader title={t.dashboard.title} description={`${ctx.company.name} · ${range.from === range.to ? range.from : `${range.from} — ${range.to}`}`}>
        <PeriodTabs current={period.key} basePath="/dashboard" labels={{ today: t.common.today, week: t.common.week, month: t.common.month, year: t.common.year }} />
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={t.dashboard.revenue} value={m(data.pnl.revenue)} icon={<TrendingUp />} tone="success" change={change(data.pnl.revenue, data.prev.revenue)} changeLabel={t.dashboard.vsPrevious} />
        <Kpi label={t.dashboard.expenses} value={m(data.pnl.expenses)} icon={<TrendingDown />} tone="danger" invert change={change(data.pnl.expenses, data.prev.expenses)} changeLabel={t.dashboard.vsPrevious} />
        <Kpi label={t.dashboard.netProfit} value={m(data.pnl.netProfit)} icon={<Gem />} tone={data.pnl.netProfit >= 0 ? "default" : "danger"} change={change(data.pnl.netProfit, data.prev.netProfit)} changeLabel={t.dashboard.vsPrevious} />
        <Kpi label={t.dashboard.salesCount} value={formatNumber(data.pnl.salesCount, locale)} icon={<ShoppingCart />} change={change(data.pnl.salesCount, data.prev.salesCount)} changeLabel={t.dashboard.vsPrevious} />
        <Kpi label={t.dashboard.cashBalance} value={m(data.money.cash)} icon={<Wallet />} />
        <Kpi label={t.dashboard.bankBalance} value={m(data.money.bank)} icon={<Landmark />} />
        <Kpi label={t.dashboard.receivable} value={m(data.debts.receivable)} icon={<ArrowDownLeft />} tone="warning" />
        <Kpi label={t.dashboard.payable} value={m(data.debts.payable)} icon={<ArrowUpRight />} tone="danger" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t.dashboard.revenueVsExpenses}</CardTitle>
            <CardDescription>
              {t.dashboard.grossProfit}: <span className="font-medium text-foreground">{m(data.pnl.grossProfit)}</span>
            </CardDescription>
          </CardHeader>
          <CardContent><RevenueExpenseChart data={chartData} currency={base} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.dashboard.expenseStructure}</CardTitle></CardHeader>
          <CardContent>
            {expensePie.length ? <DonutChart data={expensePie} currency={base} /> : <EmptyState title={t.common.noData} />}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>{t.dashboard.topProducts}</CardTitle></CardHeader>
          <CardContent>
            {data.top.length ? (
              <HBarChart data={data.top.map((p) => ({ name: p.name, value: p.revenue }))} currency={base} name={t.dashboard.revenue} />
            ) : (
              <EmptyState title={t.common.noData} icon={<ShoppingCart />} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.dashboard.productionAnalytics}</CardTitle></CardHeader>
          <CardContent>
            {data.prod.length ? (
              <ul className="grid gap-3">
                {data.prod.map((p) => (
                  <li key={p.name} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><Factory className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{p.name}</span></span>
                    <span className="text-right tabular">
                      <span className="font-semibold">{formatNumber(p.qty, locale)} {p.unit}</span>
                      <span className="block text-xs text-muted-foreground">{m(p.cost)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={t.common.noData} icon={<Factory />} />
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2 xl:col-span-1">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{t.dashboard.lowStock}</CardTitle>
            {data.low.length > 0 && <Badge variant="warning">{data.low.length}</Badge>}
          </CardHeader>
          <CardContent>
            {data.low.length ? (
              <ul className="grid gap-2.5">
                {data.low.map((p) => (
                  <li key={p.id} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" />{p.name}</span>
                    <span className="tabular text-muted-foreground"><span className="font-semibold text-destructive">{formatNumber(p.quantity, locale)}</span> / {formatNumber(p.minStock, locale)} {p.unit}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="✓" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{t.dashboard.recentTransactions}</CardTitle>
          <Link href="/finance/transactions" className="text-sm font-medium text-primary hover:underline">{t.common.view} →</Link>
        </CardHeader>
        <CardContent className="px-0">
          {data.recent.length ? (
            <Table>
              <TBody>
                {data.recent.map(({ t: tx, category, color, account }) => (
                  <TR key={tx.id}>
                    <TD className="w-28 whitespace-nowrap pl-5 text-muted-foreground tabular">{tx.date}</TD>
                    <TD>
                      <div className="font-medium">{tx.description || category || t.finance.sources[tx.source]}</div>
                      <div className="text-xs text-muted-foreground">{account}</div>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {category && <Badge variant="outline"><span className="size-1.5 rounded-full" style={{ background: color ?? undefined }} />{category}</Badge>}
                    </TD>
                    <TD className={`pr-5 text-right font-semibold tabular ${tx.type === "income" ? "text-success" : tx.type === "expense" ? "text-destructive" : ""}`}>
                      {tx.type === "income" ? "+" : tx.type === "expense" ? "−" : "⇄ "}
                      {m(tx.amount, tx.currency)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState title={t.common.noData} />
          )}
        </CardContent>
      </Card>
    </>
  );
}
