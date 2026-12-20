"use server";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { tenantAction, zBool, zCurrency, zDate, zId, zNonNeg, zOptId, zOptText, zPos, zText } from "@/lib/action";
import { assertLimit } from "@/lib/services/billing";
import { audit } from "@/lib/services/audit";
import {
  createProduction, createPurchase, createSale, createTransfer, stockIn, stockOut, type LowStockEvent,
} from "@/lib/services/inventory";
import { notifyCompany } from "@/lib/services/telegram";
import { toDb } from "@/lib/money";
import { AppError } from "@/lib/errors";
import { getBranch } from "@/lib/services/branches";

const line = z.object({ productId: zId, quantity: zPos, price: zNonNeg });

function notifyLowStock(companyId: string, events: LowStockEvent[]) {
  if (!events.length) return;
  after(async () => {
    const text = events.map((e) => `⚠️ <b>${e.name}</b>: ${e.quantity} ${e.unit} (min ${e.minStock})`).join("\n");
    await notifyCompany(companyId, text, "inventory.view").catch((e) => console.error("[lowstock.notify]", e));
  });
}

export const createProductAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({
      name: zText(200),
      sku: zOptText(60),
      kind: z.enum(["product", "raw_material"]),
      unit: zText(20),
      salePrice: zNonNeg.default(0),
      minStock: zNonNeg.default(0),
    }),
  },
  async (input, ctx, tx) => {
    await assertLimit(tx, ctx, "maxProducts");
    const [row] = await tx
      .insert(schema.products)
      .values({ companyId: ctx.companyId, ...input, salePrice: toDb(input.salePrice), minStock: toDb(input.minStock, 3) })
      .returning();
    await audit(tx, ctx, "create", "product", row!.id, input);
  },
);

export const updateProductAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({
      id: zId,
      name: zText(200),
      sku: zOptText(60),
      unit: zText(20),
      salePrice: zNonNeg,
      minStock: zNonNeg,
      archived: zBool,
    }),
  },
  async ({ id, archived, ...input }, ctx, tx) => {
    await tx
      .update(schema.products)
      .set({ ...input, salePrice: toDb(input.salePrice), minStock: toDb(input.minStock, 3), isArchived: archived })
      .where(and(eq(schema.products.id, id), eq(schema.products.companyId, ctx.companyId)));
    await audit(tx, ctx, "update", "product", id, { ...input, archived });
  },
);

/** Manual stock correction (inventory count, write-off, opening balance). */
export const adjustStockAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({ productId: zId, branchId: zId, direction: z.enum(["in", "out"]), quantity: zPos, unitCost: zNonNeg.default(0), date: zDate, note: zOptText(300) }),
  },
  async (input, ctx, tx) => {
    const branch = await getBranch(tx, ctx.companyId, input.branchId);
    if (!branch || branch.isArchived) throw new AppError("branches.unavailable");
    const events: LowStockEvent[] = [];
    const base = { productId: input.productId, branchId: branch.id, quantity: input.quantity, date: input.date, reason: "adjustment" as const, note: input.note };
    if (input.direction === "in") await stockIn(tx, ctx, { ...base, unitCost: input.unitCost });
    else await stockOut(tx, ctx, base, events);
    await audit(tx, ctx, `stock_${input.direction}`, "product", input.productId, input);
    notifyLowStock(ctx.companyId, events);
  },
);

const docSchema = z.object({
  date: zDate,
  branchId: zId,
  counterpartyId: zOptId,
  currency: zCurrency,
  items: z.array(line).min(1),
  paidAmount: zNonNeg.default(0),
  accountId: zOptId,
  note: zOptText(500),
});

export const createSaleAction = tenantAction({ permission: "sales.manage", schema: docSchema }, async (input, ctx, tx) => {
  const { sale, events } = await createSale(tx, ctx, input);
  await audit(tx, ctx, "create", "sale", sale.id, { number: sale.number, total: sale.total, currency: sale.currency });
  notifyLowStock(ctx.companyId, events);
});

export const createPurchaseAction = tenantAction({ permission: "inventory.manage", schema: docSchema }, async (input, ctx, tx) => {
  const p = await createPurchase(tx, ctx, input);
  await audit(tx, ctx, "create", "purchase", p.id, { number: p.number, total: p.total, currency: p.currency });
});

export const createProductionAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({
      date: zDate,
      branchId: zId,
      productId: zId,
      quantity: zPos,
      // empty = consume by the product's recipe
      items: z.array(z.object({ productId: zId, quantity: zPos })).default([]),
      extraCost: zNonNeg.default(0),
      note: zOptText(500),
    }),
  },
  async (input, ctx, tx) => {
    const { production, events } = await createProduction(tx, ctx, { ...input, inputs: input.items });
    await audit(tx, ctx, "create", "production", production.id, { productId: input.productId, quantity: input.quantity });
    notifyLowStock(ctx.companyId, events);
  },
);

export const createTransferAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({
      date: zDate,
      fromBranchId: zId,
      toBranchId: zId,
      items: z.array(z.object({ productId: zId, quantity: zPos })).min(1),
      note: zOptText(500),
    }),
  },
  async (input, ctx, tx) => {
    const doc = await createTransfer(tx, ctx, input);
    await audit(tx, ctx, "create", "transfer", doc.id, {
      number: doc.number, from: input.fromBranchId, to: input.toBranchId, items: input.items.length, totalCost: doc.totalCost,
    });
  },
);
