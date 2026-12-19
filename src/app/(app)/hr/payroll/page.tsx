import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Banknote } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { endOfMonthISO, startOfMonthISO, todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { PayrollDialog } from "../forms";

export default async function PayrollPage() {
  const ctx = await requirePagePermission("payroll.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const rows = await withTenant(ctx.companyId, (tx) =>
    tx.select().from(schema.payrollRuns).where(eq(schema.payrollRuns.companyId, ctx.companyId)).orderBy(desc(schema.payrollRuns.periodStart), desc(schema.payrollRuns.createdAt)),
  );
  const today = todayISO(ctx.company.timezone);
  const m = (v: string) => formatMoney(v, ctx.baseCurrency, locale);
  const variant = { draft: "secondary", approved: "default", paid: "success" } as const;
  return (
    <>
      <PageHeader title={t.nav.payroll}>
        {!ctx.readOnly && <PayrollDialog defaults={{ title: `${t.nav.payroll} ${today.slice(0, 7)}`, periodStart: startOfMonthISO(today), periodEnd: endOfMonthISO(today), workingDays: 22 }} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Banknote />} /> : (
          <Table>
            <THead><TR><TH>{t.hr.title}</TH><TH>{t.common.period}</TH><TH className="text-right">{t.hr.gross}</TH><TH className="text-right">{t.hr.advancesDeducted}</TH><TH className="text-right">{t.hr.net}</TH><TH className="text-right">{t.hr.paid}</TH><TH>{t.common.status}</TH></TR></THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD><Link href={`/hr/payroll/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link></TD>
                  <TD className="whitespace-nowrap tabular text-muted-foreground">{r.periodStart} — {r.periodEnd}</TD>
                  <TD className="text-right tabular">{m(r.totalGross)}</TD>
                  <TD className="text-right tabular">{m(r.totalAdvances)}</TD>
                  <TD className="text-right font-semibold tabular">{m(r.totalNet)}</TD>
                  <TD className="text-right tabular">{m(r.totalPaid)}</TD>
                  <TD><Badge variant={variant[r.status]}>{t.hr.payrollStatuses[r.status]}</Badge></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
