"use client";
import { useState, useTransition } from "react";
import { ClipboardCheck, ListTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog, Fld } from "@/components/ui/form";
import { Input, NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useT } from "@/lib/i18n/client";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DayReview } from "@/lib/services/production";
import { LineEditor, type ProductOpt, type Row } from "../forms";
import type { BranchOpt, Recipes } from "../options";
import { createProductionCheckAction, loadProductionDayAction, setRecipeAction } from "./actions";

/** Materials needed for one unit of a finished product. */
export function RecipeDialog({ product, products, recipes }: { product: ProductOpt; products: ProductOpt[]; recipes: Recipes }) {
  const { t } = useT();
  const initial = (): Row[] => {
    const r = recipes[product.id] ?? [];
    return r.length
      ? r.map((l, i) => ({ key: i + 1, productId: l.materialId, quantity: String(l.quantity), price: "" }))
      : [{ key: 1, productId: "", quantity: "", price: "" }];
  };
  const [rows, setRows] = useState<Row[]>(initial);
  const items = rows.filter((r) => r.productId && Number(r.quantity) > 0).map((r) => ({ materialId: r.productId, quantity: Number(r.quantity) }));
  const has = (recipes[product.id] ?? []).length > 0;
  return (
    <FormDialog
      trigger={<Button variant="ghost" size="icon" className={cn("size-8", has && "text-primary")} title={t.production.recipe}><ListTree /></Button>}
      title={`${product.name}: ${t.production.recipe}`}
      description={t.production.recipeHint}
      action={setRecipeAction}
      className="max-w-2xl"
    >
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <Fld name="items" label={`${t.production.material} · ${t.production.perUnit} (1 ${product.unit})`}>
        <LineEditor products={products.filter((p) => p.id !== product.id)} rows={rows} setRows={setRows} withPrice={false} priceField="avgCost" currency="UZS" />
      </Fld>
    </FormDialog>
  );
}

const fmtQty = (v: number, locale: string) => v.toLocaleString(locale, { maximumFractionDigits: 3 });

/**
 * End of the day: load what the workshop received, consumed and should still hold,
 * enter what is actually left, and close the day.
 */
export function DayCheckDialog({ branches, today, base }: { branches: BranchOpt[]; today: string; base: string }) {
  const { t, locale } = useT();
  // workshops first: that is where the day is normally closed
  const list = [...branches.filter((b) => b.kind === "production"), ...branches.filter((b) => b.kind === "warehouse")];
  const [branchId, setBranchId] = useState(list[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [review, setReview] = useState<DayReview | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const m = (v: number) => formatMoney(v, base, locale);

  const load = (b = branchId, d = date) =>
    start(async () => {
      const fd = new FormData();
      fd.set("branchId", b);
      fd.set("date", d);
      const r = await loadProductionDayAction(null, fd);
      if (!r.ok) {
        setError(r.error);
        setReview(null);
        return;
      }
      setError(null);
      setReview(r.data ?? null);
      setCounts(Object.fromEntries((r.data?.rows ?? []).map((x) => [x.productId, String(x.book)])));
    });

  const counted = (id: string, book: number) => {
    const v = Number((counts[id] ?? "").replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(v) && counts[id] !== "" ? v : book;
  };
  const items = (review?.rows ?? []).map((r) => ({ productId: r.productId, counted: counted(r.productId, r.book) }));
  const total = (review?.rows ?? []).reduce((a, r) => a + (counted(r.productId, r.book) - r.book) * r.avgCost, 0);
  const blocked = !review || !!review.checked || review.laterMovements || review.rows.length === 0;

  return (
    <FormDialog
      trigger={<Button><ClipboardCheck />{t.production.newCheck}</Button>}
      title={t.production.newCheck}
      description={t.production.checksSubtitle}
      action={createProductionCheckAction}
      className="max-w-5xl"
      onSuccess={() => setReview(null)}
    >
      <input type="hidden" name="branchId" value={branchId} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="items" value={JSON.stringify(blocked ? [] : items)} />
      <div className="grid grid-cols-[1fr_12rem_auto] items-end gap-3">
        <Fld name="branch" label={t.inventory.branch}>
          <NativeSelect value={branchId} onChange={(e) => { setBranchId(e.target.value); load(e.target.value, date); }}>
            {list.map((b) => <option key={b.id} value={b.id}>{b.name} · {t.branches.kinds[b.kind]}</option>)}
          </NativeSelect>
        </Fld>
        <Fld name="day" label={t.common.date}><Input type="date" value={date} onChange={(e) => { setDate(e.target.value); load(branchId, e.target.value); }} /></Fld>
        <Button type="button" variant="outline" onClick={() => load()} disabled={pending || !branchId}>{t.production.load}</Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {review && (
        <div className="grid gap-3">
          {review.output.length > 0 && (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">
              <span className="font-medium">{t.production.output}:</span>{" "}
              {review.output.map((o) => `${o.name} ${fmtQty(o.quantity, locale)} ${o.unit}`).join(" · ")}
            </p>
          )}
          {review.checked && <p className="text-sm text-warning">{t.production.checkExists} (#{review.checked.number})</p>}
          {review.laterMovements && !review.checked && <p className="text-sm text-warning">{t.production.checkLater}</p>}
          {review.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.production.noActivity}</p>
          ) : (
            <div className="max-h-[50vh] overflow-auto rounded-lg border">
              <Table>
                <THead>
                  <TR>
                    <TH>{t.production.material}</TH><TH className="text-right">{t.production.opening}</TH><TH className="text-right">{t.production.received}</TH>
                    <TH className="text-right">{t.production.consumed}</TH><TH className="text-right">{t.production.norm}</TH><TH className="text-right">{t.production.otherOut}</TH>
                    <TH className="text-right">{t.production.book}</TH><TH className="w-28 text-right">{t.production.counted}</TH><TH className="text-right">{t.production.difference}</TH>
                  </TR>
                </THead>
                <TBody>
                  {review.rows.map((r) => {
                    const diff = Math.round((counted(r.productId, r.book) - r.book) * 1000) / 1000;
                    const overNorm = r.consumed - r.norm > 0.0005;
                    return (
                      <TR key={r.productId}>
                        <TD><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.unit}</div></TD>
                        <TD className="text-right tabular text-muted-foreground">{fmtQty(r.opening, locale)}</TD>
                        <TD className="text-right tabular">{fmtQty(r.received, locale)}</TD>
                        <TD className={cn("text-right tabular", overNorm && "text-warning")} title={overNorm ? t.production.overNorm : undefined}>{fmtQty(r.consumed, locale)}</TD>
                        <TD className="text-right tabular text-muted-foreground">{fmtQty(r.norm, locale)}</TD>
                        <TD className="text-right tabular text-muted-foreground">{fmtQty(r.otherOut, locale)}</TD>
                        <TD className="text-right font-medium tabular">{fmtQty(r.book, locale)}</TD>
                        <TD><Input className="h-8 text-right" inputMode="decimal" value={counts[r.productId] ?? ""} onChange={(e) => setCounts({ ...counts, [r.productId]: e.target.value })} disabled={blocked} /></TD>
                        <TD className={cn("text-right tabular font-medium", diff < 0 ? "text-destructive" : diff > 0 ? "text-success" : "text-muted-foreground")}>
                          {diff > 0 ? "+" : ""}{fmtQty(diff, locale)}
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
          )}
          {!blocked && (
            <p className={cn("text-right text-sm font-medium", total < -0.004 ? "text-destructive" : total > 0.004 ? "text-success" : "text-muted-foreground")}>
              {t.production.variance}: {m(Math.round(total * 100) / 100)}
            </p>
          )}
          <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
        </div>
      )}
    </FormDialog>
  );
}
