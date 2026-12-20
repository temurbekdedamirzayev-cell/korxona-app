import { and, asc, eq, ilike, type SQL } from "drizzle-orm";
import { Package, AlertTriangle } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber, num } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, NativeSelect } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { str } from "@/components/pagination";
import { AdjustStockDialog, ProductDialog } from "../forms";
import { RecipeDialog } from "../production/forms";
import { inventoryOptions } from "../options";

export default async function ProductsPage(props: PageProps<"/inventory/products">) {
  const ctx = await requirePagePermission("inventory.view");
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const kind = str(sp.kind);
  const q = str(sp.q);
  const archived = sp.archived === "1";
  const branch = str(sp.branch);
  const { all, inv } = await withTenant(ctx.companyId, async (tx) => {
    const w: SQL[] = [eq(schema.products.companyId, ctx.companyId), eq(schema.products.isArchived, archived)];
    if (kind === "product" || kind === "raw_material") w.push(eq(schema.products.kind, kind));
    if (q) w.push(ilike(schema.products.name, `%${q}%`));
    const all = await tx.select().from(schema.products).where(and(...w)).orderBy(asc(schema.products.kind), asc(schema.products.name));
    return { all, inv: await inventoryOptions(tx, ctx.companyId) };
  });
  const branchName = new Map(inv.branches.map((b) => [b.id, b.name]));
  const active = branch && branchName.has(branch) ? branch : null;
  // with a branch selected, quantities (and the value) are that branch's
  const rows = all
    .map((p) => ({ ...p, quantity: active ? String(inv.stock[active]?.[p.id] ?? 0) : p.quantity }))
    .filter((p) => !active || num(p.quantity) !== 0);
  const split = (id: string) =>
    inv.branches.filter((b) => inv.stock[b.id]?.[id]).map((b) => `${b.name}: ${formatNumber(inv.stock[b.id]![id]!, locale)}`);
  const manage = ctx.permissions.has("inventory.manage") && !ctx.readOnly;
  const today = todayISO(ctx.company.timezone);
  const m = (v: number | string) => formatMoney(v, ctx.baseCurrency, locale);
  const pname = new Map(inv.products.map((p) => [p.id, p]));
  const recipeText = (id: string) =>
    (inv.recipes[id] ?? []).map((r) => `${pname.get(r.materialId)?.name ?? "?"} ${formatNumber(r.quantity, locale, 6)} ${pname.get(r.materialId)?.unit ?? ""}`).join(", ");
  const totalValue = rows.reduce((s, r) => s + num(r.quantity) * num(r.avgCost), 0);

  return (
    <>
      <PageHeader title={t.nav.products} description={`${t.inventory.stockValue}: ${m(totalValue)}`}>
        {manage && <ProductDialog />}
      </PageHeader>
      <Card className="mb-4 p-4">
        <form className="flex flex-wrap gap-3">
          <Input name="q" placeholder={t.common.search} defaultValue={q} className="max-w-xs" />
          <NativeSelect name="kind" defaultValue={kind ?? ""} className="max-w-48">
            <option value="">{t.inventory.kind}: {t.common.all}</option>
            <option value="product">{t.inventory.kinds.product}</option>
            <option value="raw_material">{t.inventory.kinds.raw_material}</option>
          </NativeSelect>
          {inv.branches.length > 1 && (
            <NativeSelect name="branch" defaultValue={active ?? ""} className="max-w-56">
              <option value="">{t.branches.all}</option>
              {inv.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </NativeSelect>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={archived} className="size-4" />{t.common.archive}</label>
          <Button type="submit" variant="secondary">{t.common.filter}</Button>
        </form>
      </Card>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Package />} /> : (
          <Table>
            <THead>
              <TR>
                <TH>{t.common.name}</TH><TH>{t.inventory.kind}</TH><TH className="text-right">{t.inventory.stock}</TH>
                <TH className="text-right">{t.inventory.avgCost}</TH><TH className="text-right">{t.inventory.salePrice}</TH>
                <TH className="text-right">{t.inventory.stockValue}</TH>{manage && <TH />}
              </TR>
            </THead>
            <TBody>
              {rows.map((p) => {
                const low = !active && num(p.minStock) > 0 && num(p.quantity) <= num(p.minStock);
                const parts = !active && inv.branches.length > 1 ? split(p.id) : [];
                return (
                  <TR key={p.id}>
                    <TD>
                      <div className="font-medium">{p.name}</div>
                      {p.sku && <div className="text-xs text-muted-foreground">{p.sku}</div>}
                      {inv.recipes[p.id]?.length ? <div className="text-xs text-muted-foreground">{t.production.recipe}: {recipeText(p.id)}</div> : null}
                    </TD>
                    <TD><Badge variant={p.kind === "product" ? "default" : "secondary"}>{t.inventory.kinds[p.kind]}</Badge></TD>
                    <TD className="whitespace-nowrap text-right tabular">
                      <span className={low ? "font-semibold text-destructive" : "font-semibold"}>{formatNumber(p.quantity, locale)}</span> <span className="text-muted-foreground">{p.unit}</span>
                      {low && <AlertTriangle className="ml-1 inline size-3.5 text-warning" />}
                      {parts.length > 0 && <div className="text-xs font-normal text-muted-foreground">{parts.join(" · ")}</div>}
                    </TD>
                    <TD className="text-right tabular">{m(p.avgCost)}</TD>
                    <TD className="text-right tabular">{num(p.salePrice) ? m(p.salePrice) : "—"}</TD>
                    <TD className="text-right font-medium tabular">{m(num(p.quantity) * num(p.avgCost))}</TD>
                    {manage && (
                      <TD className="w-32 text-right">
                        <div className="flex justify-end">
                          {p.kind === "product" && <RecipeDialog product={p} products={inv.products} recipes={inv.recipes} />}
                          <AdjustStockDialog product={p} today={today} branches={inv.branches} stock={inv.stock} />
                          <ProductDialog product={p} />
                        </div>
                      </TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
            <TFoot><TR><TD colSpan={5}>{t.common.total}</TD><TD className="text-right tabular">{m(totalValue)}</TD>{manage && <TD />}</TR></TFoot>
          </Table>
        )}
      </Card>
    </>
  );
}
