import { and, asc, count, desc, eq, type SQL } from "drizzle-orm";
import { History } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber } from "@/lib/money";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Pagination, pageNum, str } from "@/components/pagination";

const PAGE = 50;

export default async function MovementsPage(props: PageProps<"/inventory/movements">) {
  const ctx = await requirePagePermission("inventory.view");
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const product = str(sp.product);
  const branch = str(sp.branch);
  const page = pageNum(sp.page);
  const data = await withTenant(ctx.companyId, async (tx) => {
    const w: SQL[] = [eq(schema.stockMovements.companyId, ctx.companyId)];
    if (product) w.push(eq(schema.stockMovements.productId, product));
    if (branch) w.push(eq(schema.stockMovements.branchId, branch));
    const rows = await tx
      .select({ m: schema.stockMovements, name: schema.products.name, unit: schema.products.unit, branch: schema.branches.name })
      .from(schema.stockMovements)
      .innerJoin(schema.products, eq(schema.products.id, schema.stockMovements.productId))
      .innerJoin(schema.branches, eq(schema.branches.id, schema.stockMovements.branchId))
      .where(and(...w))
      .orderBy(desc(schema.stockMovements.date), desc(schema.stockMovements.seq))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    const [{ n }] = (await tx.select({ n: count() }).from(schema.stockMovements).where(and(...w))) as [{ n: number }];
    const products = await tx.select({ id: schema.products.id, name: schema.products.name }).from(schema.products).where(eq(schema.products.companyId, ctx.companyId)).orderBy(asc(schema.products.name));
    const branches = await tx.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(eq(schema.branches.companyId, ctx.companyId)).orderBy(asc(schema.branches.createdAt));
    return { rows, n, products, branches };
  });
  return (
    <>
      <PageHeader title={t.nav.movements} />
      <Card className="mb-4 p-4">
        <form className="flex gap-3">
          <NativeSelect name="product" defaultValue={product ?? ""} className="max-w-xs">
            <option value="">{t.inventory.product}: {t.common.all}</option>
            {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
          {data.branches.length > 1 && (
            <NativeSelect name="branch" defaultValue={branch ?? ""} className="max-w-56">
              <option value="">{t.branches.all}</option>
              {data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          )}
          <Button type="submit" variant="secondary">{t.common.filter}</Button>
        </form>
      </Card>
      <Card className="overflow-hidden">
        {data.rows.length === 0 ? <EmptyState title={t.common.noData} icon={<History />} /> : (
          <Table>
            <THead><TR><TH>{t.common.date}</TH><TH>{t.inventory.product}</TH><TH>{t.inventory.branch}</TH><TH>{t.common.type}</TH><TH className="text-right">{t.common.quantity}</TH><TH className="text-right">{t.inventory.unitCost}</TH><TH className="text-right">{t.common.total}</TH><TH className="text-right">{t.inventory.balanceAfter}</TH></TR></THead>
            <TBody>
              {data.rows.map(({ m: r, name, unit, branch: bname }) => (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap tabular text-muted-foreground">{r.date}</TD>
                  <TD className="font-medium">{name}</TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{bname}</TD>
                  <TD><Badge variant={r.type === "in" ? "success" : "destructive"}>{t.inventory.reasons[r.reason]}</Badge></TD>
                  <TD className={`whitespace-nowrap text-right font-semibold tabular ${r.type === "in" ? "text-success" : "text-destructive"}`}>{r.type === "in" ? "+" : "−"}{formatNumber(r.quantity, locale)} {unit}</TD>
                  <TD className="text-right tabular">{formatMoney(r.unitCost, ctx.baseCurrency, locale)}</TD>
                  <TD className="text-right tabular">{formatMoney(r.totalCost, ctx.baseCurrency, locale)}</TD>
                  <TD className="whitespace-nowrap text-right tabular text-muted-foreground">{formatNumber(branch ? r.branchBalanceAfter : r.balanceAfter, locale)} {unit}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE} total={data.n} basePath="/inventory/movements" params={{ product, branch }} />
      </Card>
    </>
  );
}
