import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { UserRound } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EmployeeDialog } from "../forms";
import { listBranches } from "@/lib/services/branches";

export default async function EmployeesPage() {
  const ctx = await requirePagePermission("hr.view");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const { rows, branches } = await withTenant(ctx.companyId, async (tx) => ({
    branches: (await listBranches(tx, ctx.companyId)).map((b) => ({ id: b.id, name: b.name })),
    rows: await tx
      .select({
        e: schema.employees,
        pendingAdvances: sql<string>`(select coalesce(sum(amount),0) from salary_advances a where a.employee_id = "employees"."id" and a.payroll_item_id is null)`,
        openCharges: sql<string>`(select coalesce(sum(amount - deducted - cancelled),0) from employee_charges c where c.employee_id = "employees"."id")`,
      })
      .from(schema.employees)
      .where(eq(schema.employees.companyId, ctx.companyId))
      .orderBy(asc(schema.employees.isActive), asc(schema.employees.fullName)),
  }));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  rows.sort((a, b) => Number(b.e.isActive) - Number(a.e.isActive));
  const manage = ctx.permissions.has("hr.manage") && !ctx.readOnly;
  const m = (v: string) => formatMoney(v, ctx.baseCurrency, locale);
  const fund = rows.filter((r) => r.e.isActive && r.e.salaryType === "monthly").reduce((s, r) => s + Number(r.e.salaryAmount), 0);
  return (
    <>
      <PageHeader title={t.nav.employees} description={`${t.hr.salaryTypes.monthly}: ${m(String(fund))}`}>{manage && <EmployeeDialog branches={branches} />}</PageHeader>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState title={t.common.noData} icon={<UserRound />} /> : (
          <Table>
            <THead><TR><TH>{t.hr.fullName}</TH><TH>{t.hr.position}</TH><TH>{t.hr.salaryType}</TH><TH className="text-right">{t.hr.salaryAmount}</TH><TH className="text-right">{t.nav.advances}</TH><TH className="text-right">{t.charges.remaining}</TH><TH>{t.common.status}</TH>{manage && <TH />}</TR></THead>
            <TBody>
              {rows.map(({ e, pendingAdvances, openCharges }) => (
                <TR key={e.id} className={e.isActive ? "" : "opacity-55"}>
                  <TD><div className="font-medium">{e.fullName}</div>{e.phone && <div className="text-xs text-muted-foreground">{e.phone}</div>}</TD>
                  <TD className="text-muted-foreground">{e.position ?? "—"}{e.branchId && branchName.get(e.branchId) ? <div className="text-xs">{branchName.get(e.branchId)}</div> : null}</TD>
                  <TD><Badge variant="secondary">{t.hr.salaryTypes[e.salaryType]}</Badge></TD>
                  <TD className="text-right font-semibold tabular">{m(e.salaryAmount)}</TD>
                  <TD className="text-right tabular">{Number(pendingAdvances) > 0 ? <span className="text-warning">{m(pendingAdvances)}</span> : "—"}</TD>
                  <TD className="text-right tabular">
                    {Number(openCharges) > 0 ? <Link href="/hr/charges" className="text-destructive hover:underline">{m(openCharges)}</Link> : "—"}
                    {e.fullLiability && <div className="text-xs text-muted-foreground">{t.hr.fullLiability}</div>}
                  </TD>
                  <TD><Badge variant={e.isActive ? "success" : "outline"}>{e.isActive ? t.hr.active : t.hr.inactive}</Badge></TD>
                  {manage && <TD className="w-12 text-right"><EmployeeDialog employee={e} branches={branches} /></TD>}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
