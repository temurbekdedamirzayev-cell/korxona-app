import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num } from "@/lib/money";

export type BranchKind = (typeof schema.branchKindEnum.enumValues)[number];

export const MAIN_BRANCH_NAME = { uz: "Asosiy ombor", ru: "Основной склад", en: "Main warehouse" } as const;

export async function getBranch(tx: Tx, companyId: string, id: string) {
  // the explicit company filter matters: a foreign key alone would accept another tenant's branch id
  const [b] = await tx
    .select()
    .from(schema.branches)
    .where(and(eq(schema.branches.id, id), eq(schema.branches.companyId, companyId)));
  return b ?? null;
}

/** Throws unless the branch belongs to the company. `null` passes through (company-wide). */
export async function assertBranch(tx: Tx, companyId: string, id: string | null | undefined) {
  if (!id) return null;
  const b = await getBranch(tx, companyId, id);
  if (!b) throw new AppError("branches.unavailable");
  return b;
}

export async function listBranches(tx: Tx, companyId: string, opts: { includeArchived?: boolean } = {}) {
  const rows = await tx
    .select()
    .from(schema.branches)
    .where(
      opts.includeArchived
        ? eq(schema.branches.companyId, companyId)
        : and(eq(schema.branches.companyId, companyId), eq(schema.branches.isArchived, false)),
    )
    .orderBy(asc(schema.branches.createdAt), asc(schema.branches.name));
  return rows;
}

/** Stock per branch and product (non-zero rows only). */
export async function branchStockRows(tx: Tx, companyId: string) {
  const res = await tx.execute<{ branch_id: string; product_id: string; quantity: string }>(
    sql`select branch_id, product_id, quantity from branch_stock where company_id = ${companyId} and quantity <> 0`,
  );
  return res.rows.map((r) => ({ branchId: r.branch_id, productId: r.product_id, quantity: num(r.quantity) }));
}

/** Per branch: number of products held and stock value at average cost. */
export async function branchSummary(tx: Tx, companyId: string) {
  const res = await tx.execute<{ branch_id: string; items: string; value: string }>(sql`
    select bs.branch_id, count(*) filter (where bs.quantity <> 0) items, coalesce(sum(bs.quantity * p.avg_cost), 0) value
    from branch_stock bs join products p on p.id = bs.product_id
    where bs.company_id = ${companyId} group by bs.branch_id`);
  return new Map(res.rows.map((r) => [r.branch_id, { items: Number(r.items), value: num(r.value) }]));
}

/** A branch can be archived only once it holds no stock. */
export async function assertBranchEmpty(tx: Tx, companyId: string, id: string) {
  const res = await tx.execute<{ n: string }>(
    sql`select count(*) n from branch_stock where company_id = ${companyId} and branch_id = ${id} and quantity <> 0`,
  );
  if (Number(res.rows[0]!.n) > 0) throw new AppError("branches.notEmpty");
}
