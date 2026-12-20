import "server-only";
import { schema, type Tx } from "@/db";
import type { Locale } from "@/lib/i18n";
import { DEFAULT_CATEGORIES } from "./accounting";
import { startTrial } from "./billing";
import { MAIN_BRANCH_NAME } from "./branches";

/**
 * Creates a tenant with sensible defaults: owner membership, trial subscription,
 * a main branch (warehouse), cash + bank accounts and a starter chart of categories. Runs in system mode.
 */
export async function createCompany(
  tx: Tx,
  input: { name: string; ownerId: string; baseCurrency?: string; locale: Locale; tin?: string | null },
) {
  const [company] = await tx
    .insert(schema.companies)
    .values({ name: input.name, baseCurrency: input.baseCurrency ?? "UZS", createdBy: input.ownerId, tin: input.tin ?? null })
    .returning();
  const companyId = company!.id;
  await tx.insert(schema.memberships).values({ companyId, userId: input.ownerId, role: "owner" });
  await startTrial(tx, companyId);
  const names = {
    cash: { uz: "Asosiy kassa", ru: "Основная касса", en: "Main cash desk" },
    bank: { uz: "Bank hisobi", ru: "Расчётный счёт", en: "Bank account" },
  };
  await tx.insert(schema.branches).values({ companyId, name: MAIN_BRANCH_NAME[input.locale], kind: "warehouse" });
  await tx.insert(schema.accounts).values([
    { companyId, name: names.cash[input.locale], type: "cash", currency: company!.baseCurrency },
    { companyId, name: names.bank[input.locale], type: "bank", currency: company!.baseCurrency },
  ]);
  await tx.insert(schema.categories).values(
    DEFAULT_CATEGORIES.map((c) => ({
      companyId,
      name: c.name[input.locale],
      type: c.type,
      color: c.color,
      keywords: c.keywords,
      systemKey: c.systemKey ?? null,
    })),
  );
  return company!;
}
