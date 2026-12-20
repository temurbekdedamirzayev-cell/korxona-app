import { desc, eq, sql } from "drizzle-orm";
import { Factory } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { inventoryOptions } from "../options";
import { ProductionDialog, TransferDialog } from "../forms";

export default async function ProductionPage() {
  const ctx = await requirePagePermission("inventory.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await tx
      .select({
        p: schema.productions,
        name: schema.products.name,
        unit: schema.products.unit,
        branch: schema.branches.name,
        inputs: sql<string>`(select string_agg(pp.name || ' ' || round(pi.quantity, 3)::text || ' ' || pp.unit, ', ') from production_inputs pi join products pp on pp.id = pi.product_id where pi.production_id = "productions"."id")`,
      })
      .from(schema.productions)
      .innerJoin(schema.products, eq(schema.products.id, schema.productions.productId))
      .innerJoin(schema.branches, eq(schema.branches.id, schema.productions.branchId))
      .where(eq(schema.productions.companyId, ctx.companyId))
      .orderBy(desc(schema.productions.date), desc(schema.productions.createdAt))
      .limit(200),
    inv: await inventoryOptions(tx, ctx.companyId),
  }));
  const m = (v: string) => formatMoney(v, ctx.baseCurrency, locale);
  return (
    <>
      <PageHeader title={t.nav.production}>
        {!ctx.readOnly && data.inv.branches.length > 1 && (
          <TransferDialog
            products={data.inv.products} branches={data.inv.branches} stock={data.inv.stock} today={todayISO(ctx.company.timezone)}
            label={t.production.issue} fromKinds={["warehouse", "trade"]} toKinds={["production"]} rawOnly
          />
        )}
        {!ctx.readOnly && <ProductionDialog products={data.inv.products} branches={data.inv.branches} stock={data.inv.stock} recipes={data.inv.recipes} today={todayISO(ctx.company.timezone)} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Factory />} /> : (
          <Table>
            <THead><TR><TH>{t.common.date}</TH><TH>{t.inventory.branch}</TH><TH>{t.inventory.output}</TH><TH className="text-right">{t.common.quantity}</TH><TH>{t.inventory.inputs}</TH><TH className="text-right">{t.inventory.unitCost}</TH><TH className="text-right">{t.inventory.cost}</TH></TR></THead>
            <TBody>
              {data.rows.map((r) => (
                <TR key={r.p.id}>
                  <TD className="whitespace-nowrap tabular text-muted-foreground">{r.p.date}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{r.branch}</TD>
                  <TD className="font-medium">{r.name}</TD>
                  <TD className="whitespace-nowrap text-right tabular">{formatNumber(r.p.quantity, locale)} {r.unit}</TD>
                  <TD className="max-w-md text-xs text-muted-foreground">{r.inputs}</TD>
                  <TD className="text-right tabular">{m(r.p.unitCost)}</TD>
                  <TD className="text-right font-semibold tabular">{m(r.p.totalCost)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
