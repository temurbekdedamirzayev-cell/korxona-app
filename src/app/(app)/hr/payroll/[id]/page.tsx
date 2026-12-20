import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber, num } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { PrintButton } from "@/components/print-button";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { financeOptions } from "../../../finance/options";
import { PayDialog, PayrollItemRow } from "../../forms";
import { approvePayrollAction } from "../../actions";

export default async function PayrollRunPage(props: PageProps<"/hr/payroll/[id]">) {
  const ctx = await requirePagePermission("payroll.manage");
  const [t, locale, { id }] = await Promise.all([getT(), getLocale(), props.params]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withTenant(ctx.companyId, async (tx) => {
    const [run] = await tx.select().from(schema.payrollRuns).where(and(eq(schema.payrollRuns.id, id), eq(schema.payrollRuns.companyId, ctx.companyId)));
    if (!run) return null;
    const items = await tx
      .select({ i: schema.payrollItems, name: schema.employees.fullName, position: schema.employees.position })
      .from(schema.payrollItems)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.payrollItems.employeeId))
      .where(eq(schema.payrollItems.payrollRunId, id))
      .orderBy(asc(schema.employees.fullName));
    return { run, items, opts: await financeOptions(tx, ctx.companyId) };
  });
  if (!data) notFound();
  const { run, items } = data;
  const m = (v: string | number) => formatMoney(v, ctx.baseCurrency, locale);
  const draft = run.status === "draft" && !ctx.readOnly;
  const due = num(run.totalNet) - num(run.totalPaid);
  return (
    <>
      <Link href="/hr/payroll" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t.nav.payroll}</Link>
      <PageHeader title={run.title} description={`${run.periodStart} — ${run.periodEnd} · ${t.hr.workingDays}: ${run.workingDays}`}>
        <Badge variant={run.status === "paid" ? "success" : run.status === "approved" ? "default" : "secondary"} className="text-sm">{t.hr.payrollStatuses[run.status]}</Badge>
        <PrintButton label={t.common.print} />
        {draft && <ActionButton action={approvePayrollAction} fields={{ id: run.id }} variant="default" size="default"><CheckCircle2 />{t.hr.approve}</ActionButton>}
        {run.status === "approved" && !ctx.readOnly && due > 0 && <PayDialog runId={run.id} accounts={data.opts.accounts} today={todayISO(ctx.company.timezone)} total={m(due)} />}
      </PageHeader>
      <Card className="overflow-hidden">
        <Table>
          <THead>
            <TR>
              <TH>{t.hr.fullName}</TH><TH>{t.hr.salaryType}</TH><TH className="text-right">{t.hr.salaryAmount}</TH>
              {draft ? <TH>{t.hr.daysWorked} · {t.hr.bonus} · {t.hr.deduction}</TH> : <><TH className="text-right">{t.hr.daysWorked}</TH><TH className="text-right">{t.hr.bonus}</TH><TH className="text-right">{t.hr.deduction}</TH></>}
              <TH className="text-right">{t.hr.gross}</TH><TH className="text-right">{t.hr.advancesDeducted}</TH><TH className="text-right">{t.hr.chargesDeducted}</TH><TH className="text-right">{t.hr.net}</TH><TH className="text-right">{t.hr.paid}</TH>
            </TR>
          </THead>
          <TBody>
            {items.map(({ i, name, position }) => (
              <TR key={i.id}>
                <TD><div className="font-medium">{name}</div><div className="text-xs text-muted-foreground">{position}</div></TD>
                <TD><Badge variant="secondary">{t.hr.salaryTypes[i.salaryType]}</Badge></TD>
                <TD className="text-right tabular">{m(i.salaryAmount)}</TD>
                {draft ? (
                  <TD><PayrollItemRow item={i} editable /></TD>
                ) : (
                  <>
                    <TD className="text-right tabular">{formatNumber(i.daysWorked, locale)}</TD>
                    <TD className="text-right tabular">{m(i.bonus)}</TD>
                    <TD className="text-right tabular">{m(i.deduction)}</TD>
                  </>
                )}
                <TD className="text-right tabular">{m(i.gross)}</TD>
                <TD className="text-right tabular text-warning">{num(i.advancesDeducted) ? `−${m(i.advancesDeducted)}` : "—"}</TD>
                <TD className="text-right tabular text-destructive">{num(i.chargesDeducted) ? `−${m(i.chargesDeducted)}` : "—"}</TD>
                <TD className="text-right font-semibold tabular">{m(i.net)}</TD>
                <TD className="text-right tabular text-success">{num(i.paidAmount) ? m(i.paidAmount) : "—"}</TD>
              </TR>
            ))}
          </TBody>
          <TFoot>
            <TR>
              <TD colSpan={draft ? 4 : 6}>{t.common.total}</TD>
              <TD className="text-right tabular">{m(run.totalGross)}</TD>
              <TD className="text-right tabular">{m(run.totalAdvances)}</TD>
              <TD className="text-right tabular">{m(run.totalCharges)}</TD>
              <TD className="text-right tabular">{m(run.totalNet)}</TD>
              <TD className="text-right tabular">{m(run.totalPaid)}</TD>
            </TR>
          </TFoot>
        </Table>
      </Card>
    </>
  );
}
