import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round3, toDb } from "@/lib/money";
import type { SvcCtx } from "./accounting";

export type RecipeLine = { materialId: string; quantity: number };

/** Recipes (materials per 1 unit) for the given finished products, or all of them. */
export async function getRecipes(tx: Tx, companyId: string, productIds?: string[]) {
  if (productIds && productIds.length === 0) return new Map<string, RecipeLine[]>();
  const rows = await tx
    .select()
    .from(schema.productRecipes)
    .where(
      productIds
        ? and(eq(schema.productRecipes.companyId, companyId), inArray(schema.productRecipes.productId, productIds))
        : eq(schema.productRecipes.companyId, companyId),
    );
  const map = new Map<string, RecipeLine[]>();
  for (const r of rows) {
    const list = map.get(r.productId) ?? [];
    list.push({ materialId: r.materialId, quantity: num(r.quantity) });
    map.set(r.productId, list);
  }
  return map;
}

/** Replaces the recipe of a finished product. An empty list removes it. */
export async function setRecipe(tx: Tx, ctx: SvcCtx, productId: string, lines: RecipeLine[]) {
  const ids = [productId, ...lines.map((l) => l.materialId)];
  if (new Set(ids).size !== ids.length) throw new AppError("errors.validation");
  const found = await tx
    .select({ id: schema.products.id, kind: schema.products.kind })
    .from(schema.products)
    .where(and(eq(schema.products.companyId, ctx.companyId), inArray(schema.products.id, ids)));
  if (found.length !== ids.length) throw new AppError("errors.notFound");
  if (found.find((p) => p.id === productId)?.kind !== "product") throw new AppError("production.recipeForProduct");
  await tx.delete(schema.productRecipes).where(and(eq(schema.productRecipes.companyId, ctx.companyId), eq(schema.productRecipes.productId, productId)));
  if (lines.length) {
    await tx.insert(schema.productRecipes).values(
      lines.map((l) => ({ companyId: ctx.companyId, productId, materialId: l.materialId, quantity: toDb(l.quantity, 6) })),
    );
  }
}

/** Materials one production run of `quantity` units needs by the recipe. */
export function normInputs(recipe: RecipeLine[], quantity: number) {
  return recipe.map((r) => ({ productId: r.materialId, quantity: round3(r.quantity * quantity) })).filter((r) => r.quantity > 0);
}
