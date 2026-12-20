import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, round3, round4, toDb } from "@/lib/money";
import { nextNumber } from "./counters";
import { activeBranch, stockIn, stockOut } from "./inventory";
import type { SvcCtx } from "./accounting";
import { getRecipes } from "./recipes";
import { createCharge } from "./charges";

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
      from stock_movements where company_id = ${cid} and branch_id = ${branch.id} and date = ${date} and reason not in ('production_check','defect')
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

export type DefectInput = {
  productId: string;
  quantity: number;
  /** employee the defect is attributed to */
  employeeId: string | null;
  /** recover the cost from that employee: with written consent (deducted from the wage) or awaiting consent */
  charge: "none" | "consent" | "pending";
  note: string | null;
};

export type ProductionCheckInput = {
  branchId: string;
  date: string;
  counts: { productId: string; counted: number }[];
  /** defective / spoiled goods of the day (finished products or raw materials held by the workshop) */
  defects?: DefectInput[];
  /** employee answerable for the workshop's stock */
  responsibleId?: string | null;
  /** part of the shortage recovered from the responsible employee */
  shortageCharge?: { amount: number; consent: boolean } | null;
  note: string | null;
};

async function activeEmployee(tx: Tx, companyId: string, id: string) {
  const [e] = await tx
    .select({ id: schema.employees.id, isActive: schema.employees.isActive, fullName: schema.employees.fullName })
    .from(schema.employees)
    .where(and(eq(schema.employees.id, id), eq(schema.employees.companyId, companyId)));
  if (!e) throw new AppError("errors.notFound");
  if (!e.isActive) throw new AppError("charges.inactive", e.fullName);
  return e;
}

/**
 * Closes a production day:
 *  1. defective / spoiled goods are written off at average cost and attributed to an employee
 *     (optionally recovered from them);
 *  2. the counted leftovers replace the book balance: a shortage (overuse against the norm,
 *     spillage, theft) is written off, a surplus (saving) taken back in, both at average cost;
 *  3. optionally part of the shortage is recovered from the responsible employee.
 * One check per branch and day.
 */
export async function createProductionCheck(tx: Tx, ctx: SvcCtx, input: ProductionCheckInput) {
  const cid = ctx.companyId;
  const ids = input.counts.map((c) => c.productId);
  if (new Set(ids).size !== ids.length) throw new AppError("errors.validation");
  const defects = input.defects ?? [];
  const defectIds = defects.map((d) => d.productId);
  if (new Set(defectIds).size !== defectIds.length || defects.some((d) => !(d.quantity > 0))) throw new AppError("errors.validation");
  if (defects.some((d) => d.charge !== "none" && !d.employeeId)) throw new AppError("charges.employeeRequired");
  if (input.shortageCharge && !input.responsibleId) throw new AppError("charges.employeeRequired");
  const branch = await activeBranch(tx, ctx, input.branchId, ["production", "warehouse"]);
  for (const id of new Set([...defects.map((d) => d.employeeId), input.responsibleId].filter((x): x is string => !!x))) await activeEmployee(tx, cid, id);

  // Lock the products, then their branch rows (the same order stockIn/stockOut use), so
  // the balances cannot move between reading the book and writing the difference.
  const defectList = defectIds.length ? sql.join(defectIds.map((d) => sql`${d}::uuid`), sql`, `) : sql`null::uuid`;
  await tx.execute(sql`select id from products where company_id = ${cid} and (kind = 'raw_material' or id in (
    select material_id from product_recipes where company_id = ${cid}) or id in (${defectList})) order by id for update`);
  await tx.execute(sql`select product_id from branch_stock where branch_id = ${branch.id} order by product_id for update`);

  const review = await productionDayReview(tx, ctx, branch.id, input.date);
  if (review.checked) throw new AppError("production.checkExists");
  if (review.laterMovements) throw new AppError("production.checkLater");
  if (!review.rows.length && !defects.length) throw new AppError("production.noActivity");
  const byId = new Map(review.rows.map((r) => [r.productId, r]));
  for (const id of ids) if (!byId.has(id)) throw new AppError("production.notMaterial");
  const counted = new Map(input.counts.map((c) => [c.productId, round3(c.counted)]));

  const number = await nextNumber(tx, cid, "production_check");
  const [doc] = await tx
    .insert(schema.productionChecks)
    .values({ companyId: cid, number, date: input.date, branchId: branch.id, varianceCost: "0", responsibleId: input.responsibleId ?? null, note: input.note, createdBy: ctx.userId })
    .returning();
  const ref = { refType: "production_check", refId: doc!.id };

  // 1. defects
  const defectQty = new Map<string, number>();
  let defectCost = 0;
  for (const d of defects) {
    const q = round3(d.quantity);
    const out = await stockOut(tx, ctx, { productId: d.productId, branchId: branch.id, quantity: q, date: input.date, reason: "defect", note: d.note, ...ref }, undefined, branch.name);
    const cost = round2(q * out.unitCost);
    defectCost += cost;
    defectQty.set(d.productId, q);
    const [row] = await tx
      .insert(schema.productionDefects)
      .values({ companyId: cid, checkId: doc!.id, productId: d.productId, quantity: toDb(q, 3), unitCost: toDb(round4(out.unitCost), 4), totalCost: toDb(cost), employeeId: d.employeeId, note: d.note })
      .returning();
    if (d.charge !== "none" && cost > 0) {
      const c = await createCharge(tx, ctx, {
        employeeId: d.employeeId!, date: input.date, reason: "defect", amount: cost, consent: d.charge === "consent",
        branchId: branch.id, checkId: doc!.id, note: d.note,
      });
      await tx.update(schema.productionDefects).set({ chargeId: c.id }).where(eq(schema.productionDefects.id, row!.id));
    }
  }

  // 2. the count
  let variance = 0;
  let shortage = 0;
  for (const r of review.rows) {
    const defect = defectQty.get(r.productId) ?? 0;
    const book = round3(r.book - defect);
    const count = counted.get(r.productId) ?? book; // not counted = as on the books
    const diff = round3(count - book);
    let unitCost = r.avgCost;
    const base = { productId: r.productId, branchId: branch.id, quantity: Math.abs(diff), date: input.date, reason: "production_check" as const, ...ref };
    if (diff < 0) unitCost = (await stockOut(tx, ctx, base, undefined, branch.name)).unitCost;
    else if (diff > 0) await stockIn(tx, ctx, { ...base, unitCost });
    const cost = round2(diff * unitCost);
    variance += cost;
    if (cost < 0) shortage -= cost;
    await tx.insert(schema.productionCheckItems).values({
      companyId: cid,
      checkId: doc!.id,
      productId: r.productId,
      opening: toDb(r.opening, 3),
      received: toDb(r.received, 3),
      consumed: toDb(r.consumed, 3),
      norm: toDb(r.norm, 3),
      otherOut: toDb(r.otherOut, 3),
      defect: toDb(defect, 3),
      book: toDb(book, 3),
      counted: toDb(count, 3),
      difference: toDb(diff, 3),
      unitCost: toDb(round4(unitCost), 4),
      varianceCost: toDb(cost),
    });
  }

  // 3. recover the shortage (or part of it) from the responsible employee
  if (input.shortageCharge) {
    const amount = round2(input.shortageCharge.amount);
    if (!(amount > 0) || amount > round2(shortage) + 0.005) throw new AppError("charges.overShortage", round2(shortage).toFixed(2));
    await createCharge(tx, ctx, {
      employeeId: input.responsibleId!, date: input.date, reason: "shortage", amount, consent: input.shortageCharge.consent,
      branchId: branch.id, checkId: doc!.id, note: input.note,
    });
  }

  const [saved] = await tx
    .update(schema.productionChecks)
    .set({ varianceCost: toDb(round2(variance)), defectCost: toDb(round2(defectCost)) })
    .where(eq(schema.productionChecks.id, doc!.id))
    .returning();
  return saved!;
}
