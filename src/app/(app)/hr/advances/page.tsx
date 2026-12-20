import { and, asc, desc, eq } from "drizzle-orm";
import { HandCoins } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { financeOptions } from "../../finance/options";
import { AdvanceDialog } from "../forms";

export default async function AdvancesPage() {
  const ctx = await requirePagePermission("payroll.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await tx
      .select({ a: schema.salaryAdvances, name: schema.employees.fullName, account: schema.accounts.name })
      .from(schema.salaryAdvances)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.salaryAdvances.employeeId))
      .innerJoin(schema.accounts, eq(schema.accounts.id, schema.salaryAdvances.accountId))
      .where(eq(schema.salaryAdvances.companyId, ctx.companyId))
      .orderBy(desc(schema.salaryAdvances.date))
      .limit(200),
    employees: await tx
      .select({ id: schema.employees.id, name: schema.employees.fullName })
      .from(schema.employees)
      .where(and(eq(schema.employees.companyId, ctx.companyId), eq(schema.employees.isActive, true)))
      .orderBy(asc(schema.employees.fullName)),
    opts: await financeOptions(tx, ctx.companyId),
  }));
  return (
    <>
      <PageHeader title={t.nav.advances}>
        {!ctx.readOnly && <AdvanceDialog employees={data.employees} accounts={data.opts.accounts} today={todayISO(ctx.company.timezone)} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? <EmptyState title={t.common.noData} icon={<HandCoins />} /> : (
          <Table>
            <THead><TR><TH>{t.common.date}</TH><TH>{t.hr.fullName}</TH><TH>{t.finance.account}</TH><TH className="text-right">{t.common.amount}</TH><TH>{t.common.status}</TH></TR></THead>
            <TBody>
              {data.rows.map(({ a, name, account }) => (
                <TR key={a.id}>
                  <TD className="tabular text-muted-foreground">{a.date}</TD>
                  <TD className="font-medium">{name}</TD>
                  <TD className="text-muted-foreground">{account}</TD>
                  <TD className="text-right font-semibold tabular">{formatMoney(a.amount, ctx.baseCurrency, locale)}</TD>
                  <TD><Badge variant={a.payrollItemId ? "success" : "warning"}>{a.payrollItemId ? t.hr.deducted : t.hr.pending}</Badge></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
