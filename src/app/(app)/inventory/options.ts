import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { schema, type Tx } from "@/db";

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
