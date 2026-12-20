import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { num } from "@/lib/money";
import { counterpartyBalances } from "@/lib/services/accounting";
import { listBranches } from "@/lib/services/branches";

/** Dropdown data shared by finance / inventory / HR forms. */
export async function financeOptions(tx: Tx, companyId: string) {
  const accounts = await tx
    .select({ id: schema.accounts.id, name: schema.accounts.name, currency: schema.accounts.currency, type: schema.accounts.type, branchId: schema.accounts.branchId })
    .from(schema.accounts)
    .where(and(eq(schema.accounts.companyId, companyId), eq(schema.accounts.isArchived, false)))
    .orderBy(asc(schema.accounts.createdAt));
  const categories = await tx
    .select({ id: schema.categories.id, name: schema.categories.name, type: schema.categories.type })
    .from(schema.categories)
    .where(eq(schema.categories.companyId, companyId))
    .orderBy(asc(schema.categories.name));
  const cps = await tx
    .select({ id: schema.counterparties.id, name: schema.counterparties.name, type: schema.counterparties.type, creditLimit: schema.counterparties.creditLimit })
    .from(schema.counterparties)
    .where(eq(schema.counterparties.companyId, companyId))
    .orderBy(asc(schema.counterparties.name));
  const bal = new Map((await counterpartyBalances(tx, companyId)).map((b) => [b.id, b]));
  const counterparties = cps.map((c) => ({
    ...c,
    creditLimit: c.creditLimit == null ? null : num(c.creditLimit),
    receivable: bal.get(c.id)?.receivable ?? 0,
  }));
  const branches = (await listBranches(tx, companyId)).map((b) => ({ id: b.id, name: b.name }));
  return { accounts, categories, counterparties, branches };
}
