import "server-only";
import { eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, round3, round4, toDb } from "@/lib/money";
import { getRate } from "./rates";
import { createTransaction, type SvcCtx } from "./accounting";
import { nextNumber } from "./counters";

type Reason = (typeof schema.movementReasonEnum.enumValues)[number];

export type LowStockEvent = { productId: string; name: string; quantity: number; minStock: number; unit: string };

async function lockProduct(tx: Tx, companyId: string, productId: string) {
  const res = await tx.execute<{ id: string; name: string; quantity: string; avg_cost: string; min_stock: string; unit: string }>(
    sql`select id, name, quantity, avg_cost, min_stock, unit from products where id = ${productId} and company_id = ${companyId} for update`,
  );
  const p = res.rows[0];
  if (!p) throw new AppError("errors.notFound");
  return { ...p, quantity: num(p.quantity), avgCost: num(p.avg_cost), minStock: num(p.min_stock) };
}

type MoveBase = {
  productId: string;
  quantity: number;
  date: string;
  reason: Reason;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
};

/** Receive stock; recomputes the moving weighted average cost. `unitCost` is in base currency. */
export async function stockIn(tx: Tx, ctx: SvcCtx, m: MoveBase & { unitCost: number }) {
  const p = await lockProduct(tx, ctx.companyId, m.productId);
  const q = round3(m.quantity);
  const prevQty = Math.max(p.quantity, 0);
  const newQty = round3(p.quantity + q);
  const newAvg = prevQty + q > 0 ? round4((prevQty * p.avgCost + q * m.unitCost) / (prevQty + q)) : round4(m.unitCost);
  await tx.insert(schema.stockMovements).values({
    companyId: ctx.companyId,
    productId: p.id,
    type: "in",
    reason: m.reason,
    quantity: toDb(q, 3),
    unitCost: toDb(m.unitCost, 4),
    totalCost: toDb(round2(q * m.unitCost)),
    balanceAfter: toDb(newQty, 3),
    avgCostAfter: toDb(newAvg, 4),
    date: m.date,
    refType: m.refType ?? null,
    refId: m.refId ?? null,
    note: m.note ?? null,
    createdBy: ctx.userId,
  });
  await tx
    .update(schema.products)
    .set({ quantity: toDb(newQty, 3), avgCost: toDb(newAvg, 4) })
    .where(eq(schema.products.id, p.id));
  return { unitCost: m.unitCost, quantity: newQty };
}

/** Issue stock at the current average cost. Throws when stock is insufficient. */
export async function stockOut(tx: Tx, ctx: SvcCtx, m: MoveBase, events?: LowStockEvent[]) {
  const p = await lockProduct(tx, ctx.companyId, m.productId);
  const q = round3(m.quantity);
  if (p.quantity + 1e-9 < q) throw new AppError("inventory.insufficientStock", `${p.name} (${p.quantity} ${p.unit})`);
  const newQty = round3(p.quantity - q);
  await tx.insert(schema.stockMovements).values({
    companyId: ctx.companyId,
    productId: p.id,
    type: "out",
    reason: m.reason,
    quantity: toDb(q, 3),
    unitCost: toDb(p.avgCost, 4),
    totalCost: toDb(round2(q * p.avgCost)),
    balanceAfter: toDb(newQty, 3),
    avgCostAfter: toDb(p.avgCost, 4),
    date: m.date,
    refType: m.refType ?? null,
    refId: m.refId ?? null,
    note: m.note ?? null,
    createdBy: ctx.userId,
  });
  await tx.update(schema.products).set({ quantity: toDb(newQty, 3) }).where(eq(schema.products.id, p.id));

  if (p.minStock > 0 && newQty <= p.minStock && p.quantity > p.minStock) {
    const ev = { productId: p.id, name: p.name, quantity: newQty, minStock: p.minStock, unit: p.unit };
    events?.push(ev);
    await tx.insert(schema.notifications).values({
      companyId: ctx.companyId,
      type: "low_stock",
      title: p.name,
      body: `${newQty} ${p.unit} ≤ ${p.minStock}`,
    });
  }
  return { unitCost: p.avgCost, quantity: newQty };
}

type Line = { productId: string; quantity: number; price: number };

export type SaleInput = {
  date: string;
  counterpartyId: string | null;
  currency: string;
  items: Line[];
  paidAmount: number;
  accountId: string | null;
  note: string | null;
};

export async function createSale(tx: Tx, ctx: SvcCtx, input: SaleInput) {
  const rate = await getRate(tx, ctx.companyId, ctx.baseCurrency, input.currency, input.date);
  const total = round2(input.items.reduce((s, i) => s + i.quantity * i.price, 0));
  if (input.paidAmount > total + 0.001) throw new AppError("errors.validation");
  if (input.paidAmount < total && !input.counterpartyId) throw new AppError("errors.validation", "counterparty");

  const number = await nextNumber(tx, ctx.companyId, "sale");
  const [sale] = await tx
    .insert(schema.sales)
    .values({
      companyId: ctx.companyId,
      number,
      date: input.date,
      counterpartyId: input.counterpartyId,
      currency: input.currency,
      rate: rate.toFixed(12),
      total: toDb(total),
      totalBase: toDb(round2(total * rate)),
      costBase: "0",
      note: input.note,
      createdBy: ctx.userId,
    })
    .returning();

  const events: LowStockEvent[] = [];
  let cost = 0;
  for (const it of input.items) {
    const out = await stockOut(tx, ctx, { ...it, date: input.date, reason: "sale", refType: "sale", refId: sale!.id }, events);
    cost += it.quantity * out.unitCost;
    await tx.insert(schema.saleItems).values({
      companyId: ctx.companyId,
      saleId: sale!.id,
      productId: it.productId,
      quantity: toDb(it.quantity, 3),
      price: toDb(it.price),
      total: toDb(round2(it.quantity * it.price)),
      unitCost: toDb(out.unitCost, 4),
    });
  }
  await tx.update(schema.sales).set({ costBase: toDb(round2(cost)) }).where(eq(schema.sales.id, sale!.id));

  if (input.paidAmount > 0 && input.accountId) {
    await settle(tx, ctx, "income", input.accountId, input.paidAmount * rate, input.date, {
      counterpartyId: input.counterpartyId,
      source: "sale",
      refType: "sale",
      refId: sale!.id,
      description: `#${number}`,
    });
  }
  return { sale: sale!, events };
}

export type PurchaseInput = SaleInput;

export async function createPurchase(tx: Tx, ctx: SvcCtx, input: PurchaseInput) {
  const rate = await getRate(tx, ctx.companyId, ctx.baseCurrency, input.currency, input.date);
  const total = round2(input.items.reduce((s, i) => s + i.quantity * i.price, 0));
  if (input.paidAmount > total + 0.001) throw new AppError("errors.validation");
  if (input.paidAmount < total && !input.counterpartyId) throw new AppError("errors.validation", "counterparty");

  const number = await nextNumber(tx, ctx.companyId, "purchase");
  const [purchase] = await tx
    .insert(schema.purchases)
    .values({
      companyId: ctx.companyId,
      number,
      date: input.date,
      counterpartyId: input.counterpartyId,
      currency: input.currency,
      rate: rate.toFixed(12),
      total: toDb(total),
      totalBase: toDb(round2(total * rate)),
      note: input.note,
      createdBy: ctx.userId,
    })
    .returning();

  for (const it of input.items) {
    await stockIn(tx, ctx, {
      ...it,
      unitCost: round4(it.price * rate),
      date: input.date,
      reason: "purchase",
      refType: "purchase",
      refId: purchase!.id,
    });
    await tx.insert(schema.purchaseItems).values({
      companyId: ctx.companyId,
      purchaseId: purchase!.id,
      productId: it.productId,
      quantity: toDb(it.quantity, 3),
      price: toDb(it.price),
      total: toDb(round2(it.quantity * it.price)),
    });
  }

  if (input.paidAmount > 0 && input.accountId) {
    await settle(tx, ctx, "expense", input.accountId, input.paidAmount * rate, input.date, {
      counterpartyId: input.counterpartyId,
      source: "purchase",
      refType: "purchase",
      refId: purchase!.id,
      description: `#${number}`,
    });
  }
  return purchase!;
}

/** Post a settlement of `amountBase` to an account, converting into the account currency. */
async function settle(
  tx: Tx,
  ctx: SvcCtx,
  type: "income" | "expense",
  accountId: string,
  amountBase: number,
  date: string,
  extra: { counterpartyId: string | null; source: "sale" | "purchase"; refType: string; refId: string; description: string },
) {
  const [acc] = await tx.select({ currency: schema.accounts.currency }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!acc) throw new AppError("errors.notFound");
  const accRate = await getRate(tx, ctx.companyId, ctx.baseCurrency, acc.currency, date);
  await createTransaction(tx, ctx, { type, accountId, date, amount: round2(amountBase / accRate), categoryId: null, ...extra });
}

export type ProductionInput = {
  date: string;
  productId: string;
  quantity: number;
  inputs: { productId: string; quantity: number }[];
  extraCost: number;
  note: string | null;
};

export async function createProduction(tx: Tx, ctx: SvcCtx, input: ProductionInput) {
  if (input.inputs.some((i) => i.productId === input.productId)) throw new AppError("errors.validation");
  const [prod] = await tx
    .insert(schema.productions)
    .values({
      companyId: ctx.companyId,
      date: input.date,
      productId: input.productId,
      quantity: toDb(input.quantity, 3),
      totalCost: "0",
      unitCost: "0",
      note: input.note,
      createdBy: ctx.userId,
    })
    .returning();

  const events: LowStockEvent[] = [];
  let total = input.extraCost;
  for (const i of input.inputs) {
    const out = await stockOut(
      tx,
      ctx,
      { ...i, date: input.date, reason: "production_out", refType: "production", refId: prod!.id },
      events,
    );
    const line = round2(i.quantity * out.unitCost);
    total += line;
    await tx.insert(schema.productionInputs).values({
      companyId: ctx.companyId,
      productionId: prod!.id,
      productId: i.productId,
      quantity: toDb(i.quantity, 3),
      unitCost: toDb(out.unitCost, 4),
      totalCost: toDb(line),
    });
  }
  const unitCost = round4(total / input.quantity);
  await stockIn(tx, ctx, {
    productId: input.productId,
    quantity: input.quantity,
    unitCost,
    date: input.date,
    reason: "production_in",
    refType: "production",
    refId: prod!.id,
  });
  await tx
    .update(schema.productions)
    .set({ totalCost: toDb(round2(total)), unitCost: toDb(unitCost, 4) })
    .where(eq(schema.productions.id, prod!.id));
  return { production: prod!, events };
}
