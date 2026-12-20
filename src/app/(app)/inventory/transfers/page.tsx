import { desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ArrowRight, Repeat } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { inventoryOptions } from "../options";
import { TransferDialog } from "../forms";

const fromB = alias(schema.branches, "from_b");
const toB = alias(schema.branches, "to_b");

export default async function TransfersPage() {
  const ctx = await requirePagePermission("inventory.view");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const data = await withTenant(ctx.companyId, async (tx) => ({
    rows: await tx
      .select({
        d: schema.stockTransfers,
        from: fromB.name,
        to: toB.name,
        lines: sql<string>`(select string_agg(p.name || ' ' || round(i.quantity, 3)::text || ' ' || p.unit, ', ' order by p.name)
          from stock_transfer_items i join products p on p.id = i.product_id where i.transfer_id = "stock_transfers"."id")`,
      })
      .from(schema.stockTransfers)
      .innerJoin(fromB, eq(fromB.id, schema.stockTransfers.fromBranchId))
      .innerJoin(toB, eq(toB.id, schema.stockTransfers.toBranchId))
      .where(eq(schema.stockTransfers.companyId, ctx.companyId))
      .orderBy(desc(schema.stockTransfers.date), desc(schema.stockTransfers.number))
      .limit(200),
    inv: await inventoryOptions(tx, ctx.companyId),
  }));
  const manage = ctx.permissions.has("inventory.manage") && !ctx.readOnly;
  return (
    <>
      <PageHeader title={t.branches.transfers}>
        {manage && <TransferDialog products={data.inv.products} branches={data.inv.branches} stock={data.inv.stock} today={todayISO(ctx.company.timezone)} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Repeat />} /> : (
          <Table>
            <THead><TR><TH>{t.inventory.number}</TH><TH>{t.common.date}</TH><TH>{t.branches.from} → {t.branches.to}</TH><TH>{t.common.items}</TH><TH className="text-right">{t.inventory.cost}</TH></TR></THead>
            <TBody>
              {data.rows.map((r) => (
                <TR key={r.d.id}>
                  <TD className="font-medium">#{r.d.number}</TD>
                  <TD className="whitespace-nowrap tabular text-muted-foreground">{r.d.date}</TD>
                  <TD className="whitespace-nowrap">{r.from} <ArrowRight className="mx-1 inline size-3.5 text-muted-foreground" /> {r.to}</TD>
                  <TD className="max-w-md text-xs text-muted-foreground">{r.lines}{r.d.note ? ` — ${r.d.note}` : ""}</TD>
                  <TD className="text-right font-semibold tabular">{formatMoney(r.d.totalCost, ctx.baseCurrency, locale)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
