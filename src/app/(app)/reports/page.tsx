import Link from "next/link";
import { and, between, desc, eq, sql } from "drizzle-orm";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber, num } from "@/lib/money";
import { branchProfit, cashFlow, debtTotals, inventoryReport, profitAndLoss, receivablesAging } from "@/lib/services/reports";
import { PageHeader } from "@/components/page-header";
import { resolvePeriod } from "@/components/period-tabs";
import { PrintButton } from "@/components/print-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

const TABS = ["pnl", "branches", "cashflow", "inventory", "payroll", "debts", "aging"] as const;
type Tab = (typeof TABS)[number];

export default async function ReportsPage(props: PageProps<"/reports">) {
  const ctx = await requirePagePermission("reports.view");
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "pnl";
  const period = resolvePeriod(sp.p, ctx.company.timezone, sp.from, sp.to);
  const range = { from: period.from, to: period.to };
  const m = (v: number | string, c = ctx.baseCurrency) => formatMoney(v, c, locale);
  const labels: Record<Tab, string> = { pnl: t.reports.pnl, cashflow: t.reports.cashflow, inventory: t.reports.inventory, payroll: t.reports.payroll, debts: t.reports.debts, branches: t.reports.byBranch, aging: t.reports.aging };

  let body: React.ReactNode = null;

  if (tab === "pnl") {
    const p = await withTenant(ctx.companyId, (tx) => profitAndLoss(tx, ctx.companyId, range));
    body = (
      <Card className="mx-auto max-w-3xl overflow-hidden">
        <Table>
          <TBody>
            <Row m={m} label={t.reports.salesRevenue} value={p.salesRevenue} indent />
            {p.incomeByCat.map((c) => <Row m={m} key={c.category_id ?? "x"} label={c.name ?? t.reports.uncategorized} value={c.total} indent />)}
            <Row m={m} label={t.dashboard.revenue} value={p.revenue} strong />
            <Row m={m} label={t.reports.cogs} value={-p.cogs} indent />
            {p.productionLoss !== 0 && <Row m={m} label={t.reports.productionLoss} value={-p.productionLoss} indent />}
            {p.defectLoss !== 0 && <Row m={m} label={t.reports.defectLoss} value={-p.defectLoss} indent />}
            {p.recoveries !== 0 && <Row m={m} label={t.reports.recoveries} value={p.recoveries} indent />}
            <Row m={m} label={t.dashboard.grossProfit} value={p.grossProfit} strong />
            {p.expenseByCat.map((c) => <Row m={m} key={c.category_id ?? "x"} label={c.name ?? t.reports.uncategorized} value={-c.total} indent />)}
            <Row m={m} label={t.reports.payrollExpenses} value={-p.payroll} indent />
            <Row m={m} label={t.reports.operatingExpenses} value={-(p.opex + p.payroll)} strong />
          </TBody>
          <TFoot>
            <TR>
              <TD className="text-base">{t.dashboard.netProfit}</TD>
              <TD className={cn("text-right text-base tabular", p.netProfit >= 0 ? "text-success" : "text-destructive")}>{m(p.netProfit)}</TD>
            </TR>
          </TFoot>
        </Table>
      </Card>
    );
  }

  if (tab === "branches") {
    const rows = await withTenant(ctx.companyId, (tx) => branchProfit(tx, ctx.companyId, range));
    const sum = (k: "salesRevenue" | "cogs" | "productionLoss" | "otherIncome" | "opex" | "payroll" | "netProfit") => rows.reduce((a, r) => a + r[k], 0);
    const kinds = t.branches.kinds as Record<string, string>;
    const lossOf = (r: (typeof rows)[number]) => r.productionLoss + r.defectLoss - r.recoveries;
    const showLoss = rows.some((r) => lossOf(r) !== 0 || r.recoveries !== 0);
    body = (
      <Card className="overflow-hidden">
        <Table>
          <THead>
            <TR>
              <TH>{t.inventory.branch}</TH><TH className="text-right">{t.reports.salesRevenue}</TH><TH className="text-right">{t.reports.cogs}</TH>
              {showLoss && <TH className="text-right">{t.reports.lossesNet}</TH>}
              <TH className="text-right">{t.reports.otherIncome}</TH><TH className="text-right">{t.reports.operatingExpenses}</TH>
              <TH className="text-right">{t.reports.payrollExpenses}</TH><TH className="text-right">{t.dashboard.netProfit}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.branchId ?? "none"}>
                <TD>
                  <div className="font-medium">{r.name ?? t.reports.companyWide}</div>
                  {r.kind && <div className="text-xs text-muted-foreground">{kinds[r.kind]}</div>}
                </TD>
                <TD className="text-right tabular">{m(r.salesRevenue)}</TD>
                <TD className="text-right tabular text-muted-foreground">−{m(r.cogs)}</TD>
                {showLoss && <TD className="text-right tabular text-muted-foreground">{m(-lossOf(r))}</TD>}
                <TD className="text-right tabular">{m(r.otherIncome)}</TD>
                <TD className="text-right tabular text-muted-foreground">−{m(r.opex)}</TD>
                <TD className="text-right tabular text-muted-foreground">−{m(r.payroll)}</TD>
                <TD className={cn("text-right font-semibold tabular", r.netProfit >= 0 ? "text-success" : "text-destructive")}>{m(r.netProfit)}</TD>
              </TR>
            ))}
          </TBody>
          <TFoot>
            <TR>
              <TD>{t.common.total}</TD>
              <TD className="text-right tabular">{m(sum("salesRevenue"))}</TD><TD className="text-right tabular">−{m(sum("cogs"))}</TD>
              {showLoss && <TD className="text-right tabular">{m(-rows.reduce((a, r) => a + lossOf(r), 0))}</TD>}
              <TD className="text-right tabular">{m(sum("otherIncome"))}</TD><TD className="text-right tabular">−{m(sum("opex"))}</TD>
              <TD className="text-right tabular">−{m(sum("payroll"))}</TD>
              <TD className={cn("text-right tabular", sum("netProfit") >= 0 ? "text-success" : "text-destructive")}>{m(sum("netProfit"))}</TD>
            </TR>
          </TFoot>
        </Table>
      </Card>
    );
  }

  if (tab === "aging") {
    const rows = await withTenant(ctx.companyId, (tx) => receivablesAging(tx, ctx.companyId, range.to));
    const keys = ["current", "d30", "d60", "d90", "d90plus"] as const;
    const head = { current: t.reports.agingCurrent, d30: t.reports.aging30, d60: t.reports.aging60, d90: t.reports.aging90, d90plus: t.reports.aging90plus };
    body = (
      <Card className="overflow-hidden">
        <Table>
          <THead>
            <TR>
              <TH>{t.inventory.customer}</TH>
              {keys.map((k) => <TH key={k} className="text-right">{head[k]}</TH>)}
              <TH className="text-right">{t.common.total}</TH><TH className="text-right">{t.reports.limitUsed}</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">{t.finance.paymentTermDays}: {r.termDays}</div>
                </TD>
                {keys.map((k) => (
                  <TD key={k} className={cn("text-right tabular", k !== "current" && r[k] > 0 && "text-destructive", r[k] === 0 && "text-muted-foreground")}>{r[k] ? m(r[k]) : "—"}</TD>
                ))}
                <TD className="text-right font-semibold tabular">{m(r.total)}</TD>
                <TD className="text-right tabular">
                  {r.creditLimit == null ? "—" : (
                    <Badge variant={r.total > r.creditLimit * 0.9 ? "warning" : "secondary"}>{r.creditLimit ? Math.round((r.total / r.creditLimit) * 100) : 100}%</Badge>
                  )}
                </TD>
              </TR>
            ))}
            {!rows.length && <TR><TD colSpan={8} className="text-center text-muted-foreground">{t.common.noData}</TD></TR>}
          </TBody>
          <TFoot>
            <TR>
              <TD>{t.common.total}</TD>
              {keys.map((k) => <TD key={k} className="text-right tabular">{m(rows.reduce((a, r) => a + r[k], 0))}</TD>)}
              <TD className="text-right tabular">{m(rows.reduce((a, r) => a + r.total, 0))}</TD><TD />
            </TR>
          </TFoot>
        </Table>
      </Card>
    );
  }

  if (tab === "cashflow") {
    const cf = await withTenant(ctx.companyId, (tx) => cashFlow(tx, ctx.companyId, range));
    const sources = t.finance.sources as Record<string, string>;
    body = (
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader><CardTitle>{t.reports.byAccount}</CardTitle></CardHeader>
          <Table>
            <THead><TR><TH>{t.finance.account}</TH><TH className="text-right">{t.reports.opening}</TH><TH className="text-right">{t.reports.inflow}</TH><TH className="text-right">{t.reports.outflow}</TH><TH className="text-right">{t.reports.closing}</TH></TR></THead>
            <TBody>
              {cf.accounts.map((a) => (
                <TR key={a.account_id}>
                  <TD className="font-medium">{a.name}</TD>
                  <TD className="text-right tabular">{m(a.opening, a.currency)}</TD>
                  <TD className="text-right tabular text-success">+{m(a.inflow, a.currency)}</TD>
                  <TD className="text-right tabular text-destructive">−{m(a.outflow, a.currency)}</TD>
                  <TD className="text-right font-semibold tabular">{m(a.closing, a.currency)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t.finance.source}</CardTitle></CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {cf.bySource.map((s) => (
              <div key={s.type + s.source} className="flex items-center justify-between">
                <span className="flex items-center gap-2"><Badge variant={s.type === "income" ? "success" : "destructive"}>{s.type === "income" ? t.reports.inflow : t.reports.outflow}</Badge>{sources[s.source]}</span>
                <span className="font-medium tabular">{m(s.total)}</span>
              </div>
            ))}
            <div className="mt-2 flex justify-between border-t pt-2 font-semibold">
              <span>{t.reports.net}</span>
              <span className="tabular">{m(cf.bySource.reduce((a, s) => a + (s.type === "income" ? s.total : -s.total), 0))}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (tab === "inventory") {
    const rows = await withTenant(ctx.companyId, (tx) => inventoryReport(tx, ctx.companyId, range));
    body = (
      <Card className="overflow-hidden">
        <Table>
          <THead><TR><TH>{t.inventory.product}</TH><TH>{t.inventory.kind}</TH><TH className="text-right">{t.reports.opening}</TH><TH className="text-right">{t.inventory.in}</TH><TH className="text-right">{t.inventory.out}</TH><TH className="text-right">{t.reports.closing}</TH><TH className="text-right">{t.inventory.avgCost}</TH><TH className="text-right">{t.inventory.stockValue}</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-medium">{r.name}</TD>
                <TD><Badge variant="secondary">{t.inventory.kinds[r.kind as "product"]}</Badge></TD>
                <TD className="text-right tabular">{formatNumber(r.opening, locale)}</TD>
                <TD className="text-right tabular text-success">+{formatNumber(r.qtyIn, locale)}</TD>
                <TD className="text-right tabular text-destructive">−{formatNumber(r.qtyOut, locale)}</TD>
                <TD className="text-right font-semibold tabular">{formatNumber(r.opening + r.qtyIn - r.qtyOut, locale)} {r.unit}</TD>
                <TD className="text-right tabular">{m(r.avgCost)}</TD>
                <TD className="text-right tabular">{m(r.value)}</TD>
              </TR>
            ))}
          </TBody>
          <TFoot><TR><TD colSpan={7}>{t.common.total}</TD><TD className="text-right tabular">{m(rows.reduce((s, r) => s + r.value, 0))}</TD></TR></TFoot>
        </Table>
      </Card>
    );
  }

  if (tab === "payroll") {
    const rows = await withTenant(ctx.companyId, (tx) =>
      tx
        .select({
          name: schema.employees.fullName,
          position: schema.employees.position,
          gross: sql<string>`sum(${schema.payrollItems.gross})`,
          adv: sql<string>`sum(${schema.payrollItems.advancesDeducted})`,
          net: sql<string>`sum(${schema.payrollItems.net})`,
          paid: sql<string>`sum(${schema.payrollItems.paidAmount})`,
        })
        .from(schema.payrollItems)
        .innerJoin(schema.payrollRuns, eq(schema.payrollRuns.id, schema.payrollItems.payrollRunId))
        .innerJoin(schema.employees, eq(schema.employees.id, schema.payrollItems.employeeId))
        .where(and(eq(schema.payrollItems.companyId, ctx.companyId), between(schema.payrollRuns.periodEnd, range.from, range.to), sql`${schema.payrollRuns.status} <> 'draft'`))
        .groupBy(schema.employees.fullName, schema.employees.position)
        .orderBy(desc(sql`sum(${schema.payrollItems.gross})`)),
    );
    const total = (k: "gross" | "adv" | "net" | "paid") => rows.reduce((s, r) => s + num(r[k]), 0);
    body = (
      <Card className="overflow-hidden">
        <Table>
          <THead><TR><TH>{t.hr.fullName}</TH><TH>{t.hr.position}</TH><TH className="text-right">{t.hr.gross}</TH><TH className="text-right">{t.hr.advancesDeducted}</TH><TH className="text-right">{t.hr.net}</TH><TH className="text-right">{t.hr.paid}</TH></TR></THead>
          <TBody>
            {rows.map((r) => (
              <TR key={r.name}>
                <TD className="font-medium">{r.name}</TD><TD className="text-muted-foreground">{r.position}</TD>
                <TD className="text-right tabular">{m(r.gross)}</TD><TD className="text-right tabular">{m(r.adv)}</TD>
                <TD className="text-right tabular">{m(r.net)}</TD><TD className="text-right tabular">{m(r.paid)}</TD>
              </TR>
            ))}
          </TBody>
          <TFoot><TR><TD colSpan={2}>{t.common.total}</TD><TD className="text-right tabular">{m(total("gross"))}</TD><TD className="text-right tabular">{m(total("adv"))}</TD><TD className="text-right tabular">{m(total("net"))}</TD><TD className="text-right tabular">{m(total("paid"))}</TD></TR></TFoot>
        </Table>
      </Card>
    );
  }

  if (tab === "debts") {
    const d = await withTenant(ctx.companyId, (tx) => debtTotals(tx, ctx.companyId));
    const list = (k: "receivable" | "payable") =>
      d.rows.filter((r) => r[k] > 0.5).sort((a, b) => b[k] - a[k]);
    body = (
      <div className="grid gap-4 lg:grid-cols-2">
        {(["receivable", "payable"] as const).map((k) => (
          <Card key={k}>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{k === "receivable" ? t.dashboard.receivable : t.dashboard.payable}</CardTitle>
              <span className="font-semibold tabular">{m(d[k])}</span>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {list(k).map((r) => (
                <div key={r.id} className="flex justify-between"><span>{r.name}</span><span className="tabular">{m(r[k])}</span></div>
              ))}
              {!list(k).length && <span className="text-muted-foreground">{t.common.noData}</span>}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <>
      <PageHeader title={t.reports.title} description={`${ctx.company.name} · ${range.from} — ${range.to}`}>
        <PrintButton label={t.common.print} />
      </PageHeader>
      <div className="no-print mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex flex-wrap gap-1 rounded-lg border bg-card p-1">
          {TABS.map((k) => (
            <Link key={k} href={{ pathname: "/reports", query: { tab: k, from: range.from, to: range.to } }} className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition", tab === k ? "bg-primary text-primary-foreground" : "hover:text-foreground")}>
              {labels[k]}
            </Link>
          ))}
        </div>
        {tab !== "debts" && (
          <form className="flex items-center gap-2">
            <input type="hidden" name="tab" value={tab} />
            <Input type="date" name="from" defaultValue={range.from} className="w-40" />
            <Input type="date" name="to" defaultValue={range.to} className="w-40" />
            <Button type="submit" variant="secondary">{t.common.filter}</Button>
          </form>
        )}
      </div>
      {body}
    </>
  );
}

function Row({ label, value, strong, indent, tone, m }: { label: string; value: number; strong?: boolean; indent?: boolean; tone?: "pos" | "neg"; m: (v: number) => string }) {
  return (
    <TR className={strong ? "bg-muted/40" : ""}>
      <TD className={cn(indent && "pl-8 text-muted-foreground", strong && "font-semibold")}>{label}</TD>
      <TD className={cn("text-right tabular", strong && "font-semibold", tone === "pos" && "text-success", tone === "neg" && "text-destructive")}>{m(value)}</TD>
    </TR>
  );
}
