import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import { Scale } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, num } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { chargeRemaining } from "@/lib/services/charges";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ChargeActions, ChargeDialog } from "../forms";

export default async function ChargesPage() {
  const ctx = await requirePagePermission("payroll.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await tx
      .select({ c: schema.employeeCharges, name: schema.employees.fullName, check: schema.productionChecks.number, branch: schema.branches.name })
      .from(schema.employeeCharges)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.employeeCharges.employeeId))
      .leftJoin(schema.productionChecks, eq(schema.productionChecks.id, schema.employeeCharges.checkId))
      .leftJoin(schema.branches, eq(schema.branches.id, schema.employeeCharges.branchId))
      .where(eq(schema.employeeCharges.companyId, ctx.companyId))
      .orderBy(desc(schema.employeeCharges.date), desc(schema.employeeCharges.number))
      .limit(300),
    employees: await tx
      .select({ id: schema.employees.id, name: schema.employees.fullName })
      .from(schema.employees)
      .where(and(eq(schema.employees.companyId, ctx.companyId), eq(schema.employees.isActive, true)))
      .orderBy(asc(schema.employees.fullName)),
  }));
  const m = (v: string | number) => formatMoney(v, ctx.baseCurrency, locale);
  const open = data.rows.reduce((s, r) => s + chargeRemaining(r.c), 0);
  const manage = !ctx.readOnly;
  return (
    <>
      <PageHeader title={t.charges.title} description={`${t.charges.open}: ${m(open)}`}>
        {manage && <ChargeDialog employees={data.employees} today={todayISO(ctx.company.timezone)} />}
      </PageHeader>
      <p className="mb-4 max-w-4xl text-sm text-muted-foreground">{t.charges.subtitle}</p>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Scale />} /> : (
          <Table>
            <THead>
              <TR>
                <TH>№</TH><TH>{t.common.date}</TH><TH>{t.nav.employees}</TH><TH>{t.charges.reason}</TH><TH>{t.charges.source}</TH>
                <TH className="text-right">{t.charges.amount}</TH><TH className="text-right">{t.charges.deducted}</TH><TH className="text-right">{t.charges.remaining}</TH>
                <TH>{t.charges.consent}</TH>{manage && <TH />}
              </TR>
            </THead>
            <TBody>
              {data.rows.map(({ c, name, check, branch }) => {
                const rest = chargeRemaining(c);
                return (
                  <TR key={c.id}>
                    <TD className="tabular text-muted-foreground">#{c.number}</TD>
                    <TD className="whitespace-nowrap tabular text-muted-foreground">{c.date}</TD>
                    <TD className="font-medium">{name}</TD>
                    <TD><Badge variant={c.reason === "shortage" ? "destructive" : "secondary"}>{t.charges.reasons[c.reason]}</Badge></TD>
                    <TD className="text-xs text-muted-foreground">
                      {c.checkId ? <Link href={`/inventory/checks/${c.checkId}`} className="text-primary hover:underline">{t.production.checks} #{check}</Link> : "—"}
                      {branch && <div>{branch}</div>}
                      {c.note && <div>{c.note}</div>}
                    </TD>
                    <TD className="text-right tabular">{m(c.amount)}</TD>
                    <TD className="text-right tabular text-success">{num(c.deducted) ? m(c.deducted) : "—"}</TD>
                    <TD className="text-right font-semibold tabular">
                      {rest > 0 ? <span className="text-destructive">{m(rest)}</span> : "—"}
                      {num(c.cancelled) > 0 && <div className="text-xs font-normal text-muted-foreground">{t.charges.cancelled}: {m(c.cancelled)}</div>}
                    </TD>
                    <TD>{rest > 0 ? <Badge variant={c.consent ? "success" : "warning"}>{c.consent ? t.charges.consentYes : t.charges.consentNo}</Badge> : null}</TD>
                    {manage && <TD className="w-64">{rest > 0 && <ChargeActions id={c.id} consent={c.consent} />}</TD>}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
