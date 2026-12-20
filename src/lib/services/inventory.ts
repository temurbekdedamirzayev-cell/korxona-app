import "server-only";
import { eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, round3, round4, toDb } from "@/lib/money";
import { getRate } from "./rates";
import { createTransaction, type SvcCtx } from "./accounting";
import { nextNumber } from "./counters";
import { getBranch, type BranchKind } from "./branches";
import { getRecipes, normInputs } from "./recipes";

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

/**
 * Locks (creating if needed) the stock row of one product in one branch.
 * Lock order everywhere: product row first, then branch rows by branch id —
 * concurrent documents therefore never deadlock.
 */
async function lockBranchQty(tx: Tx, companyId: string, branchId: string, productId: string) {
  await tx.execute(sql`
    insert into branch_stock (company_id, branch_id, product_id, quantity) values (${companyId}, ${branchId}, ${productId}, 0)
    on conflict (branch_id, product_id) do nothing`);
  const res = await tx.execute<{ quantity: string }>(
    sql`select quantity from branch_stock where branch_id = ${branchId} and product_id = ${productId} for update`,
  );
  return num(res.rows[0]!.quantity);
}

async function setBranchQty(tx: Tx, branchId: string, productId: string, q: number) {
  await tx.execute(sql`update branch_stock set quantity = ${toDb(q, 3)} where branch_id = ${branchId} and product_id = ${productId}`);
}

type MoveBase = {
  productId: string;
  branchId: string;
  quantity: number;
  date: string;
  reason: Reason;
  refType?: string | null;
  refId?: string | null;
  note?: string | null;
};

/** Receive stock into a branch; recomputes the company-wide moving weighted average cost (base currency). */
export async function stockIn(tx: Tx, ctx: SvcCtx, m: MoveBase & { unitCost: number }) {
  const p = await lockProduct(tx, ctx.companyId, m.productId);
  const bq = await lockBranchQty(tx, ctx.companyId, m.branchId, m.productId);
  const q = round3(m.quantity);
  const prevQty = Math.max(p.quantity, 0);
  const newQty = round3(p.quantity + q);
  const newBranchQty = round3(bq + q);
  const newAvg = prevQty + q > 0 ? round4((prevQty * p.avgCost + q * m.unitCost) / (prevQty + q)) : round4(m.unitCost);
  await tx.insert(schema.stockMovements).values({
    companyId: ctx.companyId,
    productId: p.id,
    branchId: m.branchId,
    type: "in",
    reason: m.reason,
    quantity: toDb(q, 3),
    unitCost: toDb(m.unitCost, 4),
    totalCost: toDb(round2(q * m.unitCost)),
    balanceAfter: toDb(newQty, 3),
    branchBalanceAfter: toDb(newBranchQty, 3),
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
  await setBranchQty(tx, m.branchId, p.id, newBranchQty);
  return { unitCost: m.unitCost, quantity: newQty };
}

/**
 * Issue stock from a branch at the current average cost. Throws when the branch
 * does not hold enough — stock sitting in another branch has to be transferred first.
 */
export async function stockOut(tx: Tx, ctx: SvcCtx, m: MoveBase, events?: LowStockEvent[], branchName?: string) {
  const p = await lockProduct(tx, ctx.companyId, m.productId);
  const bq = await lockBranchQty(tx, ctx.companyId, m.branchId, m.productId);
  const q = round3(m.quantity);
  if (bq + 1e-9 < q) {
    throw new AppError("inventory.insufficientStock", `${p.name}${branchName ? ` — ${branchName}` : ""} (${bq} ${p.unit})`);
  }
  const newQty = round3(p.quantity - q);
  const newBranchQty = round3(bq - q);
  await tx.insert(schema.stockMovements).values({
    companyId: ctx.companyId,
    productId: p.id,
    branchId: m.branchId,
    type: "out",
    reason: m.reason,
    quantity: toDb(q, 3),
    unitCost: toDb(p.avgCost, 4),
    totalCost: toDb(round2(q * p.avgCost)),
    balanceAfter: toDb(newQty, 3),
    branchBalanceAfter: toDb(newBranchQty, 3),
    avgCostAfter: toDb(p.avgCost, 4),
    date: m.date,
    refType: m.refType ?? null,
    refId: m.refId ?? null,
    note: m.note ?? null,
    createdBy: ctx.userId,
  });
  await tx.update(schema.products).set({ quantity: toDb(newQty, 3) }).where(eq(schema.products.id, p.id));
  await setBranchQty(tx, m.branchId, p.id, newBranchQty);

  // transfers do not change the company total, so they never trigger the alert
  if (m.reason !== "transfer_out" && p.minStock > 0 && newQty <= p.minStock && p.quantity > p.minStock) {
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

/** Branch must exist in this company, be active and (optionally) be of an allowed kind. */
export async function activeBranch(tx: Tx, ctx: SvcCtx, branchId: string, allowed?: BranchKind[]) {
  const b = await getBranch(tx, ctx.companyId, branchId);
  if (!b || b.isArchived) throw new AppError("branches.unavailable");
  if (allowed && !allowed.includes(b.kind)) throw new AppError("branches.wrongKind", b.name);
  return b;
}

type Line = { productId: string; quantity: number; price: number };

export type SaleInput = {
  date: string;
  branchId: string;
  counterpartyId: string | null;
  currency: string;
  items: Line[];
  paidAmount: number;
  accountId: string | null;
  note: string | null;
};

/** Receivable of one customer in base currency (credit sales minus their payments). */
export async function customerReceivable(tx: Tx, companyId: string, counterpartyId: string) {
  const res = await tx.execute<{ v: string }>(sql`
    select coalesce((select sum(total_base) from sales where company_id = ${companyId} and counterparty_id = ${counterpartyId}), 0)
      - coalesce((select sum(amount_base) from transactions where company_id = ${companyId} and counterparty_id = ${counterpartyId}
                  and type = 'income' and category_id is null), 0) v`);
  return num(res.rows[0]!.v);
}

export async function createSale(tx: Tx, ctx: SvcCtx, input: SaleInput) {
  const branch = await activeBranch(tx, ctx, input.branchId);
  const rate = await getRate(tx, ctx.companyId, ctx.baseCurrency, input.currency, input.date);
  const total = round2(input.items.reduce((s, i) => s + i.quantity * i.price, 0));
  if (input.paidAmount > total + 0.001) throw new AppError("errors.validation");
  if (input.paidAmount < total && !input.counterpartyId) throw new AppError("errors.validation", "counterparty");

  // Credit limit: the customer row is locked so two concurrent credit sales cannot both slip under it.
  if (input.counterpartyId) {
    const res = await tx.execute<{ name: string; credit_limit: string | null }>(
      sql`select name, credit_limit from counterparties where id = ${input.counterpartyId} and company_id = ${ctx.companyId} for update`,
    );
    const cp = res.rows[0];
    if (!cp) throw new AppError("errors.notFound");
    const unpaidBase = round2((total - input.paidAmount) * rate);
    if (cp.credit_limit != null && unpaidBase > 0) {
      const limit = num(cp.credit_limit);
      const debt = await customerReceivable(tx, ctx.companyId, input.counterpartyId);
      if (debt + unpaidBase > limit + 0.005) {
        throw new AppError("inventory.creditLimitExceeded", `${cp.name}: ${round2(debt)} + ${unpaidBase} > ${limit} ${ctx.baseCurrency}`);
      }
    }
  }

  const number = await nextNumber(tx, ctx.companyId, "sale");
  const [sale] = await tx
    .insert(schema.sales)
    .values({
      companyId: ctx.companyId,
      number,
      date: input.date,
      branchId: branch.id,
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
    const out = await stockOut(
      tx,
      ctx,
      { ...it, branchId: branch.id, date: input.date, reason: "sale", refType: "sale", refId: sale!.id },
      events,
      branch.name,
    );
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
      branchId: branch.id,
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
  const branch = await activeBranch(tx, ctx, input.branchId);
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
      branchId: branch.id,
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
      branchId: branch.id,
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
      branchId: branch.id,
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
  extra: { counterpartyId: string | null; branchId: string; source: "sale" | "purchase"; refType: string; refId: string; description: string },
) {
  const [acc] = await tx.select({ currency: schema.accounts.currency }).from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!acc) throw new AppError("errors.notFound");
  const accRate = await getRate(tx, ctx.companyId, ctx.baseCurrency, acc.currency, date);
  await createTransaction(tx, ctx, { type, accountId, date, amount: round2(amountBase / accRate), categoryId: null, ...extra });
}

export type ProductionInput = {
  date: string;
  branchId: string;
  productId: string;
  quantity: number;
  inputs: { productId: string; quantity: number }[];
  extraCost: number;
  note: string | null;
};

/** Production consumes raw materials of a branch and puts the output into the same branch. Shops cannot produce. */
export async function createProduction(tx: Tx, ctx: SvcCtx, input: ProductionInput) {
  const branch = await activeBranch(tx, ctx, input.branchId, ["production", "warehouse"]);
  if (!input.inputs.length) {
    // no materials given: consume exactly what the recipe allows for this quantity
    const recipe = (await getRecipes(tx, ctx.companyId, [input.productId])).get(input.productId);
    if (!recipe?.length) throw new AppError("production.noRecipe");
    input = { ...input, inputs: normInputs(recipe, input.quantity) };
  }
  if (input.inputs.some((i) => i.productId === input.productId)) throw new AppError("errors.validation");
  const [prod] = await tx
    .insert(schema.productions)
    .values({
      companyId: ctx.companyId,
      date: input.date,
      branchId: branch.id,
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
      { ...i, branchId: branch.id, date: input.date, reason: "production_out", refType: "production", refId: prod!.id },
      events,
      branch.name,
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
    branchId: branch.id,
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

export type TransferInput = {
  date: string;
  fromBranchId: string;
  toBranchId: string;
  items: { productId: string; quantity: number }[];
  note: string | null;
};

/**
 * Moves goods between branches. Each line writes an "out" movement in the source
 * and an "in" movement in the target at the current average cost, so the company
 * quantity and the average cost stay exactly the same.
 */
export async function createTransfer(tx: Tx, ctx: SvcCtx, input: TransferInput) {
  if (input.fromBranchId === input.toBranchId) throw new AppError("branches.sameBranch");
  const from = await activeBranch(tx, ctx, input.fromBranchId);
  const to = await activeBranch(tx, ctx, input.toBranchId);
  const ids = input.items.map((i) => i.productId);
  if (new Set(ids).size !== ids.length) throw new AppError("errors.validation");

  const number = await nextNumber(tx, ctx.companyId, "transfer");
  const [doc] = await tx
    .insert(schema.stockTransfers)
    .values({
      companyId: ctx.companyId,
      number,
      date: input.date,
      fromBranchId: from.id,
      toBranchId: to.id,
      totalCost: "0",
      note: input.note,
      createdBy: ctx.userId,
    })
    .returning();

  // lock branch rows in a fixed order (by branch id) to avoid deadlocks with a reverse transfer
  const [first, second] = from.id < to.id ? [from.id, to.id] : [to.id, from.id];
  let total = 0;
  for (const it of input.items) {
    await lockProduct(tx, ctx.companyId, it.productId);
    await lockBranchQty(tx, ctx.companyId, first, it.productId);
    await lockBranchQty(tx, ctx.companyId, second, it.productId);
    const base = { productId: it.productId, quantity: it.quantity, date: input.date, refType: "transfer", refId: doc!.id, note: input.note };
    const out = await stockOut(tx, ctx, { ...base, branchId: from.id, reason: "transfer_out" }, undefined, from.name);
    await stockIn(tx, ctx, { ...base, branchId: to.id, reason: "transfer_in", unitCost: out.unitCost });
    total += it.quantity * out.unitCost;
    await tx.insert(schema.stockTransferItems).values({
      companyId: ctx.companyId,
      transferId: doc!.id,
      productId: it.productId,
      quantity: toDb(it.quantity, 3),
      unitCost: toDb(out.unitCost, 4),
    });
  }
  await tx.update(schema.stockTransfers).set({ totalCost: toDb(round2(total)) }).where(eq(schema.stockTransfers.id, doc!.id));
  return { ...doc!, totalCost: toDb(round2(total)) };
}
