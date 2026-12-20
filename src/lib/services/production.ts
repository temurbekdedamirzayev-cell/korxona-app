import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, round3, round4, toDb } from "@/lib/money";
import { nextNumber } from "./counters";
import { activeBranch, stockIn, stockOut } from "./inventory";
import type { SvcCtx } from "./accounting";
import { getRecipes } from "./recipes";

export { getRecipes, normInputs, setRecipe, type RecipeLine } from "./recipes";

export type DayReviewRow = {
  productId: string; name: string; unit: string;
  opening: number; received: number; consumed: number; norm: number; otherOut: number; book: number; avgCost: number;
};

export type DayReview = {
  branch: { id: string; name: string; kind: string };
  date: string;
  output: { productId: string; name: string; unit: string; quantity: number; cost: number; runs: number }[];
  rows: DayReviewRow[];
  checked: { id: string; number: number } | null;
  laterMovements: boolean;
};

/**
 * What a production branch did with its raw materials on one day:
 * opening + received (issued from the warehouse) − consumed (production) − other outs = book balance,
 * and the consumption the recipes allow for the day's output (norm).
 */
export async function productionDayReview(tx: Tx, ctx: SvcCtx, branchId: string, date: string): Promise<DayReview> {
  const branch = await activeBranch(tx, ctx, branchId, ["production", "warehouse"]);
  const cid = ctx.companyId;
  const output = await tx.execute<{ product_id: string; name: string; unit: string; qty: string; cost: string; runs: string }>(sql`
    select p.product_id, pr.name, pr.unit, sum(p.quantity) qty, sum(p.total_cost) cost, count(*) runs
    from productions p join products pr on pr.id = p.product_id
    where p.company_id = ${cid} and p.branch_id = ${branch.id} and p.date = ${date}
    group by p.product_id, pr.name, pr.unit order by pr.name`);
  const recipes = await getRecipes(tx, cid, output.rows.map((o) => o.product_id));
  const norm = new Map<string, number>();
  for (const o of output.rows) {
    for (const r of recipes.get(o.product_id) ?? []) norm.set(r.materialId, (norm.get(r.materialId) ?? 0) + r.quantity * num(o.qty));
  }

  // Raw materials: anything of kind raw_material, plus whatever production consumed or the recipes call for.
  const rows = await tx.execute<{
    id: string; name: string; unit: string; avg_cost: string; opening: string | null; received: string; consumed: string; other_out: string; book: string;
  }>(sql`
    with day as (
      select product_id,
        sum(case when type='in' then quantity else 0 end) received,
        sum(case when type='out' and reason='production_out' then quantity else 0 end) consumed,
        sum(case when type='out' and reason<>'production_out' then quantity else 0 end) other_out
      from stock_movements where company_id = ${cid} and branch_id = ${branch.id} and date = ${date} and reason <> 'production_check'
      group by product_id)
    select p.id, p.name, p.unit, p.avg_cost,
      (select m.branch_balance_after from stock_movements m
        where m.company_id = ${cid} and m.branch_id = ${branch.id} and m.product_id = p.id and m.date < ${date}
        order by m.date desc, m.seq desc limit 1) opening,
      coalesce(d.received,0) received, coalesce(d.consumed,0) consumed, coalesce(d.other_out,0) other_out,
      coalesce(bs.quantity,0) book
    from products p
    left join day d on d.product_id = p.id
    left join branch_stock bs on bs.branch_id = ${branch.id} and bs.product_id = p.id
    where p.company_id = ${cid}
      and (p.kind = 'raw_material' or d.consumed > 0 or p.id in (select material_id from product_recipes where company_id = ${cid}))
      and (coalesce(bs.quantity,0) <> 0 or d.product_id is not null
           or exists (select 1 from stock_movements m where m.company_id = ${cid} and m.branch_id = ${branch.id} and m.product_id = p.id and m.date < ${date}))
    order by p.name`);

  const later = await tx.execute<{ n: string }>(sql`
    select count(*) n from stock_movements where company_id = ${cid} and branch_id = ${branch.id} and date > ${date}`);
  const [done] = await tx
    .select({ id: schema.productionChecks.id, number: schema.productionChecks.number })
    .from(schema.productionChecks)
    .where(and(eq(schema.productionChecks.companyId, cid), eq(schema.productionChecks.branchId, branch.id), eq(schema.productionChecks.date, date)));

  return {
    branch: { id: branch.id, name: branch.name, kind: branch.kind },
    date,
    output: output.rows.map((o) => ({ productId: o.product_id, name: o.name, unit: o.unit, quantity: num(o.qty), cost: num(o.cost), runs: Number(o.runs) })),
    rows: rows.rows
      .map((r) => {
        const opening = num(r.opening ?? 0), received = num(r.received), consumed = num(r.consumed), otherOut = num(r.other_out);
        return {
          productId: r.id, name: r.name, unit: r.unit, avgCost: num(r.avg_cost),
          opening, received, consumed, otherOut, norm: round3(norm.get(r.id) ?? 0),
          // the book balance at the end of the day (only equals the live balance when nothing is dated later)
          book: round3(opening + received - consumed - otherOut),
        };
      })
      .filter((r) => r.opening || r.received || r.consumed || r.otherOut || r.norm || r.book),
    checked: done ?? null,
    laterMovements: Number(later.rows[0]!.n) > 0,
  };
}

export type ProductionCheckInput = {
  branchId: string;
  date: string;
  counts: { productId: string; counted: number }[];
  note: string | null;
};

/**
 * Closes a production day: the counted leftovers replace the book balance. A shortage
 * (overuse against the norm, spillage, theft) is written off at average cost, a surplus
 * (saving) is taken back in at average cost. One check per branch and day.
 */
export async function createProductionCheck(tx: Tx, ctx: SvcCtx, input: ProductionCheckInput) {
  const cid = ctx.companyId;
  const ids = input.counts.map((c) => c.productId);
  if (new Set(ids).size !== ids.length) throw new AppError("errors.validation");
  const branch = await activeBranch(tx, ctx, input.branchId, ["production", "warehouse"]);

  // Lock the products, then their branch rows (the same order stockIn/stockOut use), so
  // the balances cannot move between reading the book and writing the difference.
  await tx.execute(sql`select id from products where company_id = ${cid} and (kind = 'raw_material' or id in (
    select material_id from product_recipes where company_id = ${cid})) order by id for update`);
  await tx.execute(sql`select product_id from branch_stock where branch_id = ${branch.id} order by product_id for update`);

  const review = await productionDayReview(tx, ctx, branch.id, input.date);
  if (review.checked) throw new AppError("production.checkExists");
  if (review.laterMovements) throw new AppError("production.checkLater");
  if (!review.rows.length) throw new AppError("production.noActivity");
  const byId = new Map(review.rows.map((r) => [r.productId, r]));
  for (const id of ids) if (!byId.has(id)) throw new AppError("production.notMaterial");
  const counted = new Map(input.counts.map((c) => [c.productId, round3(c.counted)]));

  const number = await nextNumber(tx, cid, "production_check");
  const [doc] = await tx
    .insert(schema.productionChecks)
    .values({ companyId: cid, number, date: input.date, branchId: branch.id, varianceCost: "0", note: input.note, createdBy: ctx.userId })
    .returning();

  let variance = 0;
  for (const r of review.rows) {
    const count = counted.get(r.productId) ?? r.book; // not counted = as on the books
    const diff = round3(count - r.book);
    let unitCost = r.avgCost;
    const base = { productId: r.productId, branchId: branch.id, quantity: Math.abs(diff), date: input.date, reason: "production_check" as const, refType: "production_check", refId: doc!.id };
    if (diff < 0) unitCost = (await stockOut(tx, ctx, base, undefined, branch.name)).unitCost;
    else if (diff > 0) await stockIn(tx, ctx, { ...base, unitCost });
    const cost = round2(diff * unitCost);
    variance += cost;
    await tx.insert(schema.productionCheckItems).values({
      companyId: cid,
      checkId: doc!.id,
      productId: r.productId,
      opening: toDb(r.opening, 3),
      received: toDb(r.received, 3),
      consumed: toDb(r.consumed, 3),
      norm: toDb(r.norm, 3),
      otherOut: toDb(r.otherOut, 3),
      book: toDb(r.book, 3),
      counted: toDb(count, 3),
      difference: toDb(diff, 3),
      unitCost: toDb(round4(unitCost), 4),
      varianceCost: toDb(cost),
    });
  }
  const [saved] = await tx
    .update(schema.productionChecks)
    .set({ varianceCost: toDb(round2(variance)) })
    .where(eq(schema.productionChecks.id, doc!.id))
    .returning();
  return saved!;
}
