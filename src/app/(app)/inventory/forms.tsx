"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2, PackagePlus, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog, Fld } from "@/components/ui/form";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { CURRENCIES, formatMoney } from "@/lib/money";
import type { AccountOpt, Opt } from "../finance/forms";
import { adjustStockAction, createProductAction, createProductionAction, createPurchaseAction, createSaleAction, createTransferAction, updateProductAction } from "./actions";
import type { BranchOpt, BranchStock } from "./options";

export type ProductOpt = { id: string; name: string; unit: string; kind: string; salePrice: string; quantity: string; avgCost: string };
export type CustomerOpt = Opt & { type: string; creditLimit?: number | null; receivable?: number };

/** Branch picker shared by all stock documents. */
function BranchField({ name, label, branches, value, onChange, allowed }: {
  name: string; label: string; branches: BranchOpt[]; value: string; onChange: (v: string) => void; allowed?: BranchOpt["kind"][];
}) {
  const { t } = useT();
  const list = allowed ? branches.filter((b) => allowed.includes(b.kind)) : branches;
  return (
    <Fld name={name} label={label}>
      <NativeSelect name={name} value={value} onChange={(e) => onChange(e.target.value)} required>
        {list.map((b) => <option key={b.id} value={b.id}>{b.name} · {t.branches.kinds[b.kind]}</option>)}
      </NativeSelect>
    </Fld>
  );
}

const firstOf = (branches: BranchOpt[], allowed?: BranchOpt["kind"][]) =>
  (allowed ? branches.find((b) => allowed.includes(b.kind)) : branches[0])?.id ?? "";

const UNITS = ["dona", "kg", "g", "l", "m", "m²", "m³", "list", "to'plam", "quti"];

export function ProductDialog({ product }: { product?: ProductOpt & { sku: string | null; minStock: string; isArchived: boolean } }) {
  const { t } = useT();
  const edit = !!product;
  return (
    <FormDialog
      trigger={edit ? <Button variant="ghost" size="icon" className="size-8"><Pencil /></Button> : <Button><Plus />{t.inventory.newProduct}</Button>}
      title={edit ? product.name : t.inventory.newProduct}
      action={edit ? updateProductAction : createProductAction}
    >
      {edit && <input type="hidden" name="id" value={product.id} />}
      <Fld name="name" label={t.common.name}><Input name="name" defaultValue={product?.name} required autoFocus /></Fld>
      <div className="grid grid-cols-3 gap-3">
        {!edit && (
          <Fld name="kind" label={t.inventory.kind}>
            <NativeSelect name="kind" defaultValue="product">
              <option value="product">{t.inventory.kinds.product}</option>
              <option value="raw_material">{t.inventory.kinds.raw_material}</option>
            </NativeSelect>
          </Fld>
        )}
        <Fld name="sku" label={t.inventory.sku}><Input name="sku" defaultValue={product?.sku ?? ""} /></Fld>
        <Fld name="unit" label={t.common.unit}>
          <Input name="unit" list="units" defaultValue={product?.unit ?? "dona"} required />
          <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        </Fld>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="salePrice" label={t.inventory.salePrice}><Input name="salePrice" inputMode="decimal" defaultValue={product ? Number(product.salePrice) : 0} /></Fld>
        <Fld name="minStock" label={t.inventory.minStock}><Input name="minStock" inputMode="decimal" defaultValue={product ? Number(product.minStock) : 0} /></Fld>
      </div>
      {edit && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" defaultChecked={product.isArchived} className="size-4 accent-[var(--primary)]" />{t.common.archive}</label>
      )}
    </FormDialog>
  );
}

export function AdjustStockDialog({ product, today, branches, stock }: { product: ProductOpt; today: string; branches: BranchOpt[]; stock: BranchStock }) {
  const { t, locale } = useT();
  const [dir, setDir] = useState<"in" | "out">("in");
  const [branchId, setBranchId] = useState(firstOf(branches));
  const have = stock[branchId]?.[product.id] ?? 0;
  return (
    <FormDialog trigger={<Button variant="ghost" size="icon" className="size-8"><PackagePlus /></Button>} title={`${product.name}: ${t.inventory.reasons.adjustment}`} action={adjustStockAction}>
      <input type="hidden" name="productId" value={product.id} />
      <input type="hidden" name="direction" value={dir} />
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(["in", "out"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setDir(k)} className={`rounded-md py-1.5 text-sm font-medium transition ${dir === k ? "bg-card shadow-sm" : "text-muted-foreground"}`}>
            {k === "in" ? t.inventory.stockIn : t.inventory.stockOut}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Fld name="quantity" label={`${t.common.quantity} (${product.unit})`}><Input name="quantity" inputMode="decimal" required autoFocus /></Fld>
        {dir === "in" && <Fld name="unitCost" label={t.inventory.unitCost}><Input name="unitCost" inputMode="decimal" defaultValue={Number(product.avgCost) || ""} /></Fld>}
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
      <BranchField name="branchId" label={`${t.inventory.branch} (${t.inventory.stock}: ${have.toLocaleString(locale)} ${product.unit})`} branches={branches} value={branchId} onChange={setBranchId} />
      <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
    </FormDialog>
  );
}

type Row = { key: number; productId: string; quantity: string; price: string };

function LineEditor({ products, rows, setRows, withPrice, priceField, currency, qtyOf }: {
  products: ProductOpt[]; rows: Row[]; setRows: (r: Row[]) => void; withPrice: boolean; priceField: "salePrice" | "avgCost"; currency: string;
  /** quantity shown next to each product (the selected branch); defaults to the company total */
  qtyOf?: (p: ProductOpt) => number;
}) {
  const { t, locale } = useT();
  const update = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-[1fr_6rem_7rem_2rem] gap-2 text-xs font-medium text-muted-foreground">
        <span>{t.inventory.product}</span><span>{t.common.quantity}</span><span>{withPrice ? t.common.price : ""}</span><span />
      </div>
      {rows.map((r) => {
        const p = products.find((x) => x.id === r.productId);
        return (
          <div key={r.key} className="grid grid-cols-[1fr_6rem_7rem_2rem] items-center gap-2">
            <NativeSelect value={r.productId} onChange={(e) => {
              const np = products.find((x) => x.id === e.target.value);
              update(r.key, { productId: e.target.value, price: np ? String(Number(np[priceField]) || "") : r.price });
            }}>
              <option value="">—</option>
              {products.map((x) => <option key={x.id} value={x.id}>{x.name} ({qtyOf ? qtyOf(x) : Number(x.quantity)} {x.unit})</option>)}
            </NativeSelect>
            <Input inputMode="decimal" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} placeholder={p?.unit} />
            {withPrice ? <Input inputMode="decimal" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })} /> : <span />}
            <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => setRows(rows.filter((x) => x.key !== r.key))} disabled={rows.length === 1}><Trash2 /></Button>
          </div>
        );
      })}
      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, { key: Date.now(), productId: "", quantity: "", price: "" }])}><Plus />{t.common.addRow}</Button>
        {withPrice && (
          <span className="text-sm">{t.common.total}: <b className="tabular">{formatMoney(rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.price) || 0), 0), currency, locale)}</b></span>
        )}
      </div>
    </div>
  );
}

export function DocumentDialog({ kind, products, counterparties, accounts, baseCurrency, today, branches, stock }: {
  kind: "sale" | "purchase"; products: ProductOpt[]; counterparties: CustomerOpt[]; accounts: AccountOpt[]; baseCurrency: string; today: string;
  branches: BranchOpt[]; stock: BranchStock;
}) {
  const { t, locale } = useT();
  const [rows, setRows] = useState<Row[]>([{ key: 1, productId: "", quantity: "", price: "" }]);
  const [currency, setCurrency] = useState(baseCurrency);
  const [branchId, setBranchId] = useState(firstOf(branches));
  const [cpId, setCpId] = useState("");
  const items = useMemo(
    () => rows.filter((r) => r.productId && Number(r.quantity) > 0).map((r) => ({ productId: r.productId, quantity: Number(r.quantity), price: Number(r.price) || 0 })),
    [rows],
  );
  const total = items.reduce((s, i) => s + i.quantity * i.price, 0);
  const sale = kind === "sale";
  const here = stock[branchId] ?? {};
  // a sale can only take what the selected branch holds
  const list = sale ? products.filter((p) => (here[p.id] ?? 0) > 0) : products;
  const cps = counterparties.filter((c) => c.type === "both" || c.type === (sale ? "customer" : "supplier"));
  const cp = cps.find((c) => c.id === cpId);
  // prefer the cash desk of the selected branch
  const accs = [...accounts].sort((a, b) => Number(b.branchId === branchId) - Number(a.branchId === branchId));
  return (
    <FormDialog
      trigger={<Button><Plus />{sale ? t.inventory.newSale : t.inventory.newPurchase}</Button>}
      title={sale ? t.inventory.newSale : t.inventory.newPurchase}
      action={sale ? createSaleAction : createPurchaseAction}
      className="max-w-2xl"
      onSuccess={() => setRows([{ key: Date.now(), productId: "", quantity: "", price: "" }])}
    >
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <div className="grid grid-cols-2 gap-3">
        <BranchField name="branchId" label={t.inventory.branch} branches={branches} value={branchId} onChange={(v) => { setBranchId(v); if (sale) setRows([{ key: Date.now(), productId: "", quantity: "", price: "" }]); }} />
        <Fld name="counterpartyId" label={sale ? t.inventory.customer : t.inventory.supplier} hint={sale && cp ? creditHint(t, cp, baseCurrency, locale) : undefined}>
          <NativeSelect name="counterpartyId" value={cpId} onChange={(e) => setCpId(e.target.value)}><option value="">—</option>{cps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect>
        </Fld>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
        <Fld name="currency" label={t.common.currency}>
          <NativeSelect name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        </Fld>
      </div>
      <Fld name="items" label={t.common.items}>
        <LineEditor products={list} rows={rows} setRows={setRows} withPrice priceField={sale ? "salePrice" : "avgCost"} currency={currency} qtyOf={(p) => here[p.id] ?? 0} />
      </Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="paidAmount" label={`${t.inventory.paidNow} (${currency})`} hint={t.inventory.paidNowHint}>
          <Input name="paidAmount" inputMode="decimal" key={total} defaultValue={total ? String(Math.round(total * 100) / 100) : "0"} />
        </Fld>
        <Fld name="accountId" label={t.inventory.payToAccount}>
          <NativeSelect name="accountId" key={branchId}>{accs.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</NativeSelect>
        </Fld>
      </div>
      <Fld name="note" label={t.common.note}><Textarea name="note" rows={2} /></Fld>
    </FormDialog>
  );
}

function creditHint(t: ReturnType<typeof useT>["t"], cp: CustomerOpt, base: string, locale: string) {
  const debt = `${t.finance.receivable}: ${formatMoney(Math.max(0, cp.receivable ?? 0), base, locale as never)}`;
  if (cp.creditLimit == null) return debt;
  const free = Math.max(0, cp.creditLimit - (cp.receivable ?? 0));
  return `${debt} · ${t.finance.creditLimit}: ${formatMoney(cp.creditLimit, base, locale as never)} (${t.finance.creditAvailable}: ${formatMoney(free, base, locale as never)})`;
}

const PRODUCTION_KINDS: BranchOpt["kind"][] = ["production", "warehouse"];

export function ProductionDialog({ products, today, branches, stock }: { products: ProductOpt[]; today: string; branches: BranchOpt[]; stock: BranchStock }) {
  const { t } = useT();
  const [rows, setRows] = useState<Row[]>([{ key: 1, productId: "", quantity: "", price: "" }]);
  const [branchId, setBranchId] = useState(firstOf(branches, PRODUCTION_KINDS));
  const here = stock[branchId] ?? {};
  const items = rows.filter((r) => r.productId && Number(r.quantity) > 0).map((r) => ({ productId: r.productId, quantity: Number(r.quantity) }));
  const outputs = products.filter((p) => p.kind === "product");
  const inputs = products.filter((p) => (here[p.id] ?? 0) > 0);
  return (
    <FormDialog trigger={<Button><Plus />{t.inventory.newProduction}</Button>} title={t.inventory.newProduction} action={createProductionAction} className="max-w-2xl" onSuccess={() => setRows([{ key: Date.now(), productId: "", quantity: "", price: "" }])}>
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <div className="grid grid-cols-3 gap-3">
        <Fld name="productId" label={t.inventory.output} className="col-span-3 sm:col-span-1">
          <NativeSelect name="productId" required defaultValue=""><option value="" disabled>—</option>{outputs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>
        </Fld>
        <Fld name="quantity" label={t.common.quantity}><Input name="quantity" inputMode="decimal" required /></Fld>
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
      <BranchField name="branchId" label={t.inventory.branch} branches={branches} allowed={PRODUCTION_KINDS} value={branchId} onChange={(v) => { setBranchId(v); setRows([{ key: Date.now(), productId: "", quantity: "", price: "" }]); }} />
      <Fld name="items" label={t.inventory.inputs}>
        <LineEditor products={inputs} rows={rows} setRows={setRows} withPrice={false} priceField="avgCost" currency="UZS" qtyOf={(p) => here[p.id] ?? 0} />
      </Fld>
      <div className="grid grid-cols-2 gap-3">
        <Fld name="extraCost" label={`${t.inventory.cost} (+)`}><Input name="extraCost" inputMode="decimal" defaultValue="0" /></Fld>
        <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
      </div>
    </FormDialog>
  );
}

export function TransferDialog({ products, today, branches, stock }: { products: ProductOpt[]; today: string; branches: BranchOpt[]; stock: BranchStock }) {
  const { t } = useT();
  const [rows, setRows] = useState<Row[]>([{ key: 1, productId: "", quantity: "", price: "" }]);
  const [from, setFrom] = useState(firstOf(branches));
  const [to, setTo] = useState(branches.find((b) => b.id !== firstOf(branches))?.id ?? "");
  const here = stock[from] ?? {};
  const items = rows.filter((r) => r.productId && Number(r.quantity) > 0).map((r) => ({ productId: r.productId, quantity: Number(r.quantity) }));
  const reset = () => setRows([{ key: Date.now(), productId: "", quantity: "", price: "" }]);
  return (
    <FormDialog trigger={<Button disabled={branches.length < 2}><Plus />{t.branches.newTransfer}</Button>} title={t.branches.newTransfer} action={createTransferAction} className="max-w-2xl" onSuccess={reset}>
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <div className="grid grid-cols-3 gap-3">
        <BranchField name="fromBranchId" label={t.branches.from} branches={branches} value={from} onChange={(v) => { setFrom(v); reset(); }} />
        <BranchField name="toBranchId" label={t.branches.to} branches={branches.filter((b) => b.id !== from)} value={to} onChange={setTo} />
        <Fld name="date" label={t.common.date}><Input name="date" type="date" defaultValue={today} /></Fld>
      </div>
      <Fld name="items" label={t.common.items}>
        <LineEditor products={products.filter((p) => (here[p.id] ?? 0) > 0)} rows={rows} setRows={setRows} withPrice={false} priceField="avgCost" currency="UZS" qtyOf={(p) => here[p.id] ?? 0} />
      </Fld>
      <Fld name="note" label={t.common.note}><Input name="note" /></Fld>
    </FormDialog>
  );
}
