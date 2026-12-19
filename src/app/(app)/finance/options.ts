import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { schema, type Tx } from "@/db";

/** Dropdown data shared by finance / inventory / HR forms. */
export async function financeOptions(tx: Tx, companyId: string) {
  const accounts = await tx
    .select({ id: schema.accounts.id, name: schema.accounts.name, currency: schema.accounts.currency, type: schema.accounts.type })
    .from(schema.accounts)
    .where(and(eq(schema.accounts.companyId, companyId), eq(schema.accounts.isArchived, false)))
    .orderBy(asc(schema.accounts.createdAt));
  const categories = await tx
    .select({ id: schema.categories.id, name: schema.categories.name, type: schema.categories.type })
    .from(schema.categories)
    .where(eq(schema.categories.companyId, companyId))
    .orderBy(asc(schema.categories.name));
  const counterparties = await tx
    .select({ id: schema.counterparties.id, name: schema.counterparties.name, type: schema.counterparties.type })
    .from(schema.counterparties)
    .where(eq(schema.counterparties.companyId, companyId))
    .orderBy(asc(schema.counterparties.name));
  return { accounts, categories, counterparties };
}
