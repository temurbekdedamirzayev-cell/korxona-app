import Link from "next/link";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { ClipboardCheck } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, num } from "@/lib/money";
import { cn, todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { inventoryOptions } from "../options";
import { DayCheckDialog } from "../production/forms";

export default async function ProductionChecksPage() {
  const ctx = await requirePagePermission("inventory.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await tx
      .select({
        c: schema.productionChecks,
        branch: schema.branches.name,
        output: sql<string | null>`(select string_agg(x.name || ' ' || round(x.q, 3)::text || ' ' || x.unit, ', ') from (
            select p.name, p.unit, sum(pr.quantity) q from productions pr join products p on p.id = pr.product_id
            where pr.branch_id = "production_checks"."branch_id" and pr.date = "production_checks"."date" group by p.name, p.unit order by p.name) x)`,
        shortage: sql<string>`(select coalesce(sum(variance_cost),0) from production_check_items i where i.check_id = "production_checks"."id" and i.variance_cost < 0)`,
        saving: sql<string>`(select coalesce(sum(variance_cost),0) from production_check_items i where i.check_id = "production_checks"."id" and i.variance_cost > 0)`,
      })
      .from(schema.productionChecks)
      .innerJoin(schema.branches, eq(schema.branches.id, schema.productionChecks.branchId))
      .where(eq(schema.productionChecks.companyId, ctx.companyId))
      .orderBy(desc(schema.productionChecks.date), desc(schema.productionChecks.number))
      .limit(200),
    inv: await inventoryOptions(tx, ctx.companyId),
    employees: await tx
      .select({ id: schema.employees.id, name: schema.employees.fullName, branchId: schema.employees.branchId })
      .from(schema.employees)
      .where(and(eq(schema.employees.companyId, ctx.companyId), eq(schema.employees.isActive, true)))
      .orderBy(asc(schema.employees.fullName)),
  }));
  const m = (v: string | number) => formatMoney(v, ctx.baseCurrency, locale);
  return (
    <>
      <PageHeader title={t.production.checks} description={t.production.checksSubtitle}>
        {!ctx.readOnly && <DayCheckDialog branches={data.inv.branches} today={todayISO(ctx.company.timezone)} base={ctx.baseCurrency} employees={data.employees} products={data.inv.products} stock={data.inv.stock} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? <EmptyState title={t.common.noData} icon={<ClipboardCheck />} /> : (
          <Table>
            <THead>
              <TR>
                <TH>№</TH><TH>{t.common.date}</TH><TH>{t.inventory.branch}</TH><TH>{t.production.output}</TH>
                <TH className="text-right">{t.production.shortage}</TH><TH className="text-right">{t.production.saving}</TH><TH className="text-right">{t.production.defectCost}</TH><TH className="text-right">{t.production.variance}</TH>
              </TR>
            </THead>
            <TBody>
              {data.rows.map((r) => (
                <TR key={r.c.id}>
                  <TD><Link href={`/inventory/checks/${r.c.id}`} className="font-medium text-primary hover:underline">#{r.c.number}</Link></TD>
                  <TD className="whitespace-nowrap tabular text-muted-foreground">{r.c.date}</TD>
                  <TD className="whitespace-nowrap">{r.branch}</TD>
                  <TD className="max-w-md text-xs text-muted-foreground">{r.output ?? "—"}</TD>
                  <TD className="text-right tabular text-destructive">{num(r.shortage) ? m(r.shortage) : "—"}</TD>
                  <TD className="text-right tabular text-success">{num(r.saving) ? m(r.saving) : "—"}</TD>
                  <TD className="text-right tabular text-destructive">{num(r.c.defectCost) ? m(r.c.defectCost) : "—"}</TD>
                  <TD className={cn("text-right font-semibold tabular", num(r.c.varianceCost) < 0 ? "text-destructive" : num(r.c.varianceCost) > 0 ? "text-success" : "")}>{m(r.c.varianceCost)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
