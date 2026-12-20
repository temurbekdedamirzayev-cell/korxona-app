"use server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { tenantAction, zBool, zCurrency, zDate, zId, zNonNeg, zNum, zOptId, zOptInt, zOptNonNeg, zOptText, zPos, zText } from "@/lib/action";
import { assertBranch } from "@/lib/services/branches";
import { AppError } from "@/lib/errors";
import { createTransaction, deleteTransaction } from "@/lib/services/accounting";
import { audit } from "@/lib/services/audit";
import { crossRates, fetchCbuRates, upsertRate } from "@/lib/services/rates";
import { formatRate, toDb } from "@/lib/money";
import { todayISO } from "@/lib/utils";

export const createTransactionAction = tenantAction(
  {
    permission: "transactions.create",
    schema: z.object({
      type: z.enum(["income", "expense", "transfer"]),
      date: zDate,
      accountId: zId,
      toAccountId: zOptId,
      amount: zPos,
      toAmount: zNum.optional(),
      categoryId: zOptId,
      counterpartyId: zOptId,
      branchId: zOptId,
      description: zOptText(500),
    }),
  },
  async ({ branchId, ...input }, ctx, tx) => {
    // empty branch field → take the account's branch
    const row = await createTransaction(tx, ctx, { ...input, ...(branchId ? { branchId } : {}), source: "manual" });
    await audit(tx, ctx, "create", "transaction", row.id, { type: row.type, amount: row.amount, currency: row.currency });
  },
);

export const deleteTransactionAction = tenantAction(
  { permission: "finance.manage", schema: z.object({ id: zId }) },
  async ({ id }, ctx, tx) => {
    const row = await deleteTransaction(tx, ctx.companyId, id);
    await audit(tx, ctx, "delete", "transaction", id, { type: row.type, amount: row.amount, currency: row.currency, date: row.date });
  },
);

export const createAccountAction = tenantAction(
  {
    permission: "finance.manage",
    schema: z.object({ name: zText(120), type: z.enum(["cash", "bank", "card"]), currency: zCurrency, openingBalance: zNonNeg.default(0), branchId: zOptId }),
  },
  async (input, ctx, tx) => {
    await assertBranch(tx, ctx.companyId, input.branchId);
    const [row] = await tx
      .insert(schema.accounts)
      .values({ companyId: ctx.companyId, ...input, openingBalance: toDb(input.openingBalance) })
      .returning();
    await audit(tx, ctx, "create", "account", row!.id, input);
  },
);

export const updateAccountAction = tenantAction(
  { permission: "finance.manage", schema: z.object({ id: zId, name: zText(120), archived: zBool, branchId: zOptId }) },
  async ({ id, name, archived, branchId }, ctx, tx) => {
    await assertBranch(tx, ctx.companyId, branchId);
    await tx
      .update(schema.accounts)
      .set({ name, isArchived: archived, branchId })
      .where(and(eq(schema.accounts.id, id), eq(schema.accounts.companyId, ctx.companyId)));
    await audit(tx, ctx, "update", "account", id, { name, archived, branchId });
  },
);

export const createCategoryAction = tenantAction(
  {
    permission: "finance.manage",
    schema: z.object({
      name: zText(120),
      type: z.enum(["income", "expense"]),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#64748b"),
      keywords: zOptText(500),
    }),
  },
  async (input, ctx, tx) => {
    const [row] = await tx.insert(schema.categories).values({ companyId: ctx.companyId, ...input }).returning();
    await audit(tx, ctx, "create", "category", row!.id, input);
  },
);

export const deleteCategoryAction = tenantAction(
  { permission: "finance.manage", schema: z.object({ id: zId }) },
  async ({ id }, ctx, tx) => {
    const [row] = await tx
      .delete(schema.categories)
      .where(and(eq(schema.categories.id, id), eq(schema.categories.companyId, ctx.companyId)))
      .returning();
    if (!row) throw new AppError("errors.notFound");
    if (row.systemKey) throw new AppError("errors.forbidden");
    await audit(tx, ctx, "delete", "category", id, { name: row.name });
  },
);

export const setRateAction = tenantAction(
  { permission: "finance.manage", schema: z.object({ currency: zCurrency, rate: zPos, date: zDate }) },
  async ({ currency, rate, date }, ctx, tx) => {
    if (currency === ctx.baseCurrency) throw new AppError("errors.validation");
    await upsertRate(tx, ctx.companyId, currency, rate, date);
    await audit(tx, ctx, "set", "exchange_rate", currency, { rate, date });
  },
);

export const fetchCbuRatesAction = tenantAction(
  { permission: "finance.manage", schema: z.object({}) },
  async (_input, ctx, tx) => {
    const cbu = await fetchCbuRates(["USD", "EUR", "RUB", "KZT", "CNY", "GBP", "TRY", "AED"]).catch(() => {
      throw new AppError("errors.generic", "cbu.uz");
    });
    const rates = crossRates(cbu, ctx.baseCurrency);
    if (!rates.length) throw new AppError("errors.validation", `CBU: ${ctx.baseCurrency}`);
    for (const r of rates) await upsertRate(tx, ctx.companyId, r.currency, r.rate, r.date || todayISO(), "cbu");
    await audit(tx, ctx, "fetch", "exchange_rate", null, { count: rates.length });
    return { ok: true as const, message: rates.map((r) => `${r.currency} ${formatRate(r.rate)}`).join(" · ") };
  },
);

export const createCounterpartyAction = tenantAction(
  {
    permission: "finance.manage",
    schema: z.object({
      name: zText(200),
      type: z.enum(["customer", "supplier", "both"]),
      phone: zOptText(30),
      tin: zOptText(20),
      note: zOptText(500),
      creditLimit: zOptNonNeg,
      paymentTermDays: zOptInt,
    }),
  },
  async ({ creditLimit, ...input }, ctx, tx) => {
    const [row] = await tx
      .insert(schema.counterparties)
      .values({ companyId: ctx.companyId, ...input, creditLimit: creditLimit == null ? null : toDb(creditLimit) })
      .returning();
    await audit(tx, ctx, "create", "counterparty", row!.id, { ...input, creditLimit });
  },
);

export const updateCounterpartyAction = tenantAction(
  {
    permission: "finance.manage",
    schema: z.object({
      id: zId,
      name: zText(200),
      phone: zOptText(30),
      tin: zOptText(20),
      creditLimit: zOptNonNeg,
      paymentTermDays: zOptInt,
    }),
  },
  async ({ id, creditLimit, ...input }, ctx, tx) => {
    const [row] = await tx
      .update(schema.counterparties)
      .set({ ...input, creditLimit: creditLimit == null ? null : toDb(creditLimit) })
      .where(and(eq(schema.counterparties.id, id), eq(schema.counterparties.companyId, ctx.companyId)))
      .returning();
    if (!row) throw new AppError("errors.notFound");
    await audit(tx, ctx, "update", "counterparty", id, { ...input, creditLimit });
  },
);

/** Receive money from a customer / pay a supplier — settles debt, not P&L. */
export const settleCounterpartyAction = tenantAction(
  {
    permission: "finance.manage",
    schema: z.object({ counterpartyId: zId, type: z.enum(["income", "expense"]), accountId: zId, amount: zPos, date: zDate, description: zOptText(500) }),
  },
  async (input, ctx, tx) => {
    const row = await createTransaction(tx, ctx, { ...input, categoryId: null, source: "manual" });
    await audit(tx, ctx, "settle", "counterparty", input.counterpartyId, { transactionId: row.id, amount: row.amount, currency: row.currency });
  },
);
