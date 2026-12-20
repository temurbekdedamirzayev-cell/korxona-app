import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { branchStockRows, listBranches } from "@/lib/services/branches";
import { getRecipes, type RecipeLine } from "@/lib/services/recipes";

export async function productOptions(tx: Tx, companyId: string) {
  return tx
    .select({
      id: schema.products.id,
      name: schema.products.name,
      unit: schema.products.unit,
      kind: schema.products.kind,
      salePrice: schema.products.salePrice,
      quantity: schema.products.quantity,
      avgCost: schema.products.avgCost,
    })
    .from(schema.products)
    .where(and(eq(schema.products.companyId, companyId), eq(schema.products.isArchived, false)))
    .orderBy(asc(schema.products.name));
}

export type BranchOpt = { id: string; name: string; kind: "production" | "trade" | "warehouse" };
/** branchId → productId → quantity */
export type BranchStock = Record<string, Record<string, number>>;
/** finished productId → materials per 1 unit */
export type Recipes = Record<string, RecipeLine[]>;

/** Everything the document dialogs need: products, active branches and per-branch stock. */
export async function inventoryOptions(tx: Tx, companyId: string) {
  const products = await productOptions(tx, companyId);
  const branches: BranchOpt[] = (await listBranches(tx, companyId)).map((b) => ({ id: b.id, name: b.name, kind: b.kind }));
  const stock: BranchStock = {};
  for (const r of await branchStockRows(tx, companyId)) (stock[r.branchId] ??= {})[r.productId] = r.quantity;
  const recipes: Recipes = Object.fromEntries(await getRecipes(tx, companyId));
  return { products, branches, stock, recipes };
}
