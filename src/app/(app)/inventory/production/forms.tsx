"use client";
import { useState, useTransition } from "react";
import { ClipboardCheck, ListTree, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog, Fld } from "@/components/ui/form";
import { Input, NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useT } from "@/lib/i18n/client";
import { formatMoney, num } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { DayReview } from "@/lib/services/production";
import { LineEditor, type ProductOpt, type Row } from "../forms";
import type { BranchOpt, BranchStock, Recipes } from "../options";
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
export type EmployeeOpt = { id: string; name: string; branchId: string | null };
type DefectRow = { key: number; productId: string; quantity: string; employeeId: string; charge: "none" | "consent" | "pending"; note: string };
const parseNum = (s: string) => {
  const v = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};

export function DayCheckDialog({ branches, today, base, employees, products, stock }: {
  branches: BranchOpt[]; today: string; base: string; employees: EmployeeOpt[]; products: ProductOpt[]; stock: BranchStock;
}) {
  const { t, locale } = useT();
  // workshops first: that is where the day is normally closed
  const list = [...branches.filter((b) => b.kind === "production"), ...branches.filter((b) => b.kind === "warehouse")];
  const [branchId, setBranchId] = useState(list[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [review, setReview] = useState<DayReview | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [defects, setDefects] = useState<DefectRow[]>([]);
  const [responsibleId, setResponsibleId] = useState("");
  const [shortageAmount, setShortageAmount] = useState("");
  const [shortageConsent, setShortageConsent] = useState(false);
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
      setDefects([]);
      setShortageAmount("");
      setShortageConsent(false);
    });

  const counted = (id: string, book: number) => {
    const v = Number((counts[id] ?? "").replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(v) && counts[id] !== "" ? v : book;
  };
  // defects leave the stock first, so the book a row is compared with is what is left after them
  const defectQty = (id: string) => defects.filter((d) => d.productId === id).reduce((a, d) => a + parseNum(d.quantity), 0);
  const rows = (review?.rows ?? []).map((r) => ({ ...r, book: Math.round((r.book - defectQty(r.productId)) * 1000) / 1000 }));
  const items = rows.map((r) => ({ productId: r.productId, counted: counted(r.productId, r.book) }));
  const total = rows.reduce((a, r) => a + (counted(r.productId, r.book) - r.book) * r.avgCost, 0);
  const shortage = Math.round(rows.reduce((a, r) => a + Math.min(0, (counted(r.productId, r.book) - r.book) * r.avgCost), 0) * -100) / 100;
  const validDefects = defects.filter((d) => d.productId && parseNum(d.quantity) > 0);
  const blocked = !review || !!review.checked || review.laterMovements || (review.rows.length === 0 && validDefects.length === 0);
  const held = stock[branchId] ?? {};
  const defectProducts = products.filter((p) => (held[p.id] ?? 0) > 0);
  const costOf = (id: string) => num(products.find((p) => p.id === id)?.avgCost ?? 0);
  const defectCost = validDefects.reduce((a, d) => a + parseNum(d.quantity) * costOf(d.productId), 0);
  const staff = [...employees].sort((a, b) => Number(b.branchId === branchId) - Number(a.branchId === branchId) || a.name.localeCompare(b.name));
  const setDefect = (key: number, patch: Partial<DefectRow>) => setDefects(defects.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const defectsJson = validDefects.map((d) => ({
    productId: d.productId, quantity: parseNum(d.quantity), employeeId: d.employeeId || null, charge: d.employeeId ? d.charge : "none", note: d.note.trim() || null,
  }));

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
      <input type="hidden" name="defectsJson" value={JSON.stringify(blocked ? [] : defectsJson)} />
      <input type="hidden" name="responsibleId" value={responsibleId} />
      <input type="hidden" name="shortageAmount" value={responsibleId && shortage > 0 ? shortageAmount.replace(/\s/g, "").replace(",", ".") : ""} />
      {shortageConsent && <input type="hidden" name="shortageConsent" value="on" />}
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
          {rows.length === 0 ? (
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
                  {rows.map((r) => {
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
          {!review.checked && !review.laterMovements && (
            <div className="grid gap-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{t.production.defects}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => setDefects([...defects, { key: Date.now(), productId: "", quantity: "", employeeId: "", charge: "none", note: "" }])}>
                  <Plus />{t.production.addDefect}
                </Button>
              </div>
              {defects.map((d) => {
                const p = products.find((x) => x.id === d.productId);
                return (
                  <div key={d.key} className="grid grid-cols-[1fr_6rem_1fr_15rem_auto] items-center gap-2">
                    <NativeSelect value={d.productId} onChange={(e) => setDefect(d.key, { productId: e.target.value })} aria-label={t.production.material}>
                      <option value="">—</option>
                      {defectProducts.map((x) => <option key={x.id} value={x.id} disabled={x.id !== d.productId && defects.some((o) => o.productId === x.id)}>{x.name} ({fmtQty(held[x.id] ?? 0, locale)} {x.unit})</option>)}
                    </NativeSelect>
                    <Input className="h-9 text-right" inputMode="decimal" placeholder={p?.unit ?? ""} value={d.quantity} onChange={(e) => setDefect(d.key, { quantity: e.target.value })} aria-label={t.common.quantity} />
                    <NativeSelect value={d.employeeId} onChange={(e) => setDefect(d.key, { employeeId: e.target.value, charge: e.target.value ? d.charge : "none" })} aria-label={t.production.defectEmployee}>
                      <option value="">{t.production.defectEmployee}: —</option>
                      {staff.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </NativeSelect>
                    <NativeSelect value={d.charge} disabled={!d.employeeId} onChange={(e) => setDefect(d.key, { charge: e.target.value as DefectRow["charge"] })} aria-label={t.production.recover}>
                      <option value="none">{t.charges.none}</option>
                      <option value="consent">{t.charges.withConsent}</option>
                      <option value="pending">{t.charges.pending}</option>
                    </NativeSelect>
                    <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => setDefects(defects.filter((o) => o.key !== d.key))} title={t.common.delete}><Trash2 /></Button>
                  </div>
                );
              })}
              {validDefects.length > 0 && <p className="text-right text-sm text-destructive">{t.production.defectCost}: {m(Math.round(defectCost * 100) / 100)}</p>}
            </div>
          )}
          {!blocked && (
            <p className={cn("text-right text-sm font-medium", total < -0.004 ? "text-destructive" : total > 0.004 ? "text-success" : "text-muted-foreground")}>
              {t.production.variance}: {m(Math.round(total * 100) / 100)}
            </p>
          )}
          {!blocked && (
            <div className="grid grid-cols-[1fr_12rem] items-end gap-3">
              <Fld name="responsibleId" label={t.production.responsible}>
                <NativeSelect value={responsibleId} onChange={(e) => setResponsibleId(e.target.value)}>
                  <option value="">—</option>
                  {staff.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </NativeSelect>
              </Fld>
              {shortage > 0 && responsibleId && (
                <Fld name="shortageAmount" label={`${t.production.chargeShortage} (≤ ${m(shortage)})`}>
                  <Input className="text-right" inputMode="decimal" value={shortageAmount} placeholder="0" onChange={(e) => setShortageAmount(e.target.value)} />
                </Fld>
              )}
              {shortage > 0 && responsibleId && (
                <label className="col-span-2 flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={shortageConsent} onChange={(e) => setShortageConsent(e.target.checked)} />
                  {t.charges.consent}
                  <button type="button" className="ml-auto text-xs text-primary hover:underline" onClick={() => setShortageAmount(String(shortage))}>{t.production.shortageTotal}: {m(shortage)}</button>
                </label>
              )}
            </div>
          )}
          <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
        </div>
      )}
    </FormDialog>
  );
}
