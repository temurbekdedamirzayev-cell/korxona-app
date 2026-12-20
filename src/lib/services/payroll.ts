import "server-only";
import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, toDb } from "@/lib/money";
import { accountBalances, createTransaction, systemCategory, type SvcCtx } from "./accounting";
import { getRate } from "./rates";
import { allocateCharges, deductibleCharges, deductionRoom } from "./charges";

export function computeGross(p: {
  salaryType: "monthly" | "daily";
  salaryAmount: number;
  daysWorked: number;
  workingDays: number;
  bonus: number;
}) {
  const base =
    p.salaryType === "daily"
      ? p.salaryAmount * p.daysWorked
      : p.workingDays > 0
        ? (p.salaryAmount * Math.min(p.daysWorked, p.workingDays)) / p.workingDays
        : 0;
  return round2(base + p.bonus);
}

async function pendingAdvances(tx: Tx, companyId: string, employeeId: string, upTo: string) {
  return tx
    .select()
    .from(schema.salaryAdvances)
    .where(
      and(
        eq(schema.salaryAdvances.companyId, companyId),
        eq(schema.salaryAdvances.employeeId, employeeId),
        isNull(schema.salaryAdvances.payrollItemId),
        lte(schema.salaryAdvances.date, upTo),
      ),
    )
    .orderBy(asc(schema.salaryAdvances.date), asc(schema.salaryAdvances.createdAt));
}

/** Greedy: deduct whole advances (oldest first) while they fit into what is payable. */
function pickAdvances<T extends { amount: string }>(advances: T[], payable: number) {
  const picked: T[] = [];
  let sum = 0;
  for (const a of advances) {
    const v = num(a.amount);
    if (sum + v <= payable + 1e-9) {
      picked.push(a);
      sum += v;
    }
  }
  return { picked, sum: round2(sum) };
}

/**
 * Deductions of one payroll item: manual deduction, then advances (whole, oldest first),
 * then consented damages within the 50 % limit (Labour Code art. 270), oldest first and
 * in parts if needed.
 */
async function itemDeductions(tx: Tx, companyId: string, employeeId: string, gross: number, deduction: number, upTo: string, lock = false) {
  const payable = Math.max(0, gross - deduction);
  const adv = pickAdvances(await pendingAdvances(tx, companyId, employeeId, upTo), payable);
  const room = deductionRoom(gross, deduction + adv.sum, payable - adv.sum);
  const ch = allocateCharges(await deductibleCharges(tx, companyId, employeeId, upTo, lock), room);
  return { payable, adv, ch, net: round2(payable - adv.sum - ch.sum) };
}

export async function createPayrollRun(
  tx: Tx,
  ctx: SvcCtx,
  input: { title: string; periodStart: string; periodEnd: string; workingDays: number },
) {
  const [run] = await tx
    .insert(schema.payrollRuns)
    .values({ companyId: ctx.companyId, ...input, createdBy: ctx.userId })
    .returning();
  const emps = await tx
    .select()
    .from(schema.employees)
    .where(and(eq(schema.employees.companyId, ctx.companyId), eq(schema.employees.isActive, true)));

  // daily workers default to the number of working days as well; edit per row afterwards
  for (const e of emps) {
    const gross = computeGross({
      salaryType: e.salaryType,
      salaryAmount: num(e.salaryAmount),
      daysWorked: input.workingDays,
      workingDays: input.workingDays,
      bonus: 0,
    });
    const d = await itemDeductions(tx, ctx.companyId, e.id, gross, 0, input.periodEnd);
    await tx.insert(schema.payrollItems).values({
      companyId: ctx.companyId,
      payrollRunId: run!.id,
      employeeId: e.id,
      branchId: e.branchId,
      salaryType: e.salaryType,
      salaryAmount: e.salaryAmount,
      daysWorked: String(input.workingDays),
      gross: toDb(gross),
      advancesDeducted: toDb(d.adv.sum),
      chargesDeducted: toDb(d.ch.sum),
      net: toDb(d.net),
    });
  }
  await recalcTotals(tx, run!.id);
  return run!;
}

async function getRun(tx: Tx, companyId: string, runId: string) {
  const [run] = await tx
    .select()
    .from(schema.payrollRuns)
    .where(and(eq(schema.payrollRuns.id, runId), eq(schema.payrollRuns.companyId, companyId)))
    .for("update");
  if (!run) throw new AppError("errors.notFound");
  return run;
}

export async function updatePayrollItem(
  tx: Tx,
  ctx: SvcCtx,
  input: { itemId: string; daysWorked: number; bonus: number; deduction: number },
) {
  const [item] = await tx
    .select()
    .from(schema.payrollItems)
    .where(and(eq(schema.payrollItems.id, input.itemId), eq(schema.payrollItems.companyId, ctx.companyId)));
  if (!item) throw new AppError("errors.notFound");
  const run = await getRun(tx, ctx.companyId, item.payrollRunId);
  if (run.status !== "draft") throw new AppError("errors.forbidden");

  const gross = computeGross({
    salaryType: item.salaryType,
    salaryAmount: num(item.salaryAmount),
    daysWorked: input.daysWorked,
    workingDays: run.workingDays,
    bonus: input.bonus,
  });
  const d = await itemDeductions(tx, ctx.companyId, item.employeeId, gross, input.deduction, run.periodEnd);
  await tx
    .update(schema.payrollItems)
    .set({
      daysWorked: String(input.daysWorked),
      bonus: toDb(input.bonus),
      deduction: toDb(input.deduction),
      gross: toDb(gross),
      advancesDeducted: toDb(d.adv.sum),
      chargesDeducted: toDb(d.ch.sum),
      net: toDb(d.net),
    })
    .where(eq(schema.payrollItems.id, item.id));
  await recalcTotals(tx, run.id);
}

/** Locks in the advance and damage deductions — from here on the run is immutable. */
export async function approvePayrollRun(tx: Tx, ctx: SvcCtx, runId: string) {
  const run = await getRun(tx, ctx.companyId, runId);
  if (run.status !== "draft") throw new AppError("errors.forbidden");
  const items = await tx.select().from(schema.payrollItems).where(eq(schema.payrollItems.payrollRunId, run.id));
  for (const item of items) {
    // charges are locked: two runs approved at once cannot deduct the same damage twice
    const d = await itemDeductions(tx, ctx.companyId, item.employeeId, num(item.gross), num(item.deduction), run.periodEnd, true);
    for (const a of d.adv.picked) {
      await tx.update(schema.salaryAdvances).set({ payrollItemId: item.id }).where(eq(schema.salaryAdvances.id, a.id));
    }
    for (const a of d.ch.alloc) {
      await tx.insert(schema.employeeChargeDeductions).values({ companyId: ctx.companyId, chargeId: a.charge.id, payrollItemId: item.id, amount: toDb(a.amount) });
      await tx
        .update(schema.employeeCharges)
        .set({ deducted: sql`${schema.employeeCharges.deducted} + ${toDb(a.amount)}` })
        .where(eq(schema.employeeCharges.id, a.charge.id));
    }
    await tx
      .update(schema.payrollItems)
      .set({ advancesDeducted: toDb(d.adv.sum), chargesDeducted: toDb(d.ch.sum), net: toDb(d.net) })
      .where(eq(schema.payrollItems.id, item.id));
  }
  await tx.update(schema.payrollRuns).set({ status: "approved" }).where(eq(schema.payrollRuns.id, run.id));
  await recalcTotals(tx, run.id);
}

/** Pays every outstanding net amount from one account (cash or bank). */
export async function payPayrollRun(tx: Tx, ctx: SvcCtx, runId: string, accountId: string, date: string) {
  const run = await getRun(tx, ctx.companyId, runId);
  if (run.status !== "approved") throw new AppError("errors.forbidden");
  const items = await tx
    .select({ item: schema.payrollItems, name: schema.employees.fullName })
    .from(schema.payrollItems)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.payrollItems.employeeId))
    .where(eq(schema.payrollItems.payrollRunId, run.id));

  const [acc] = await tx.select().from(schema.accounts).where(eq(schema.accounts.id, accountId));
  if (!acc) throw new AppError("errors.notFound");
  const accRate = await getRate(tx, ctx.companyId, ctx.baseCurrency, acc.currency, date);
  const due = items.map((r) => ({ ...r, due: round2(num(r.item.net) - num(r.item.paidAmount)) })).filter((r) => r.due > 0);
  const totalDue = round2(due.reduce((s, r) => s + r.due / accRate, 0));
  const bal = (await accountBalances(tx, ctx.companyId, [accountId])).get(accountId) ?? 0;
  if (bal + 1e-9 < totalDue) throw new AppError("finance.insufficientFunds", `${acc.name}: ${bal.toFixed(2)} ${acc.currency}`);

  const salaryCat = await systemCategory(tx, ctx.companyId, "salary");
  for (const r of due) {
    await createTransaction(tx, ctx, {
      type: "expense",
      date,
      accountId,
      amount: round2(r.due / accRate),
      categoryId: salaryCat,
      description: `${run.title}: ${r.name}`,
      source: "payroll",
      refType: "payroll_item",
      refId: r.item.id,
    });
    await tx.update(schema.payrollItems).set({ paidAmount: r.item.net }).where(eq(schema.payrollItems.id, r.item.id));
  }
  await tx.update(schema.payrollRuns).set({ status: "paid" }).where(eq(schema.payrollRuns.id, run.id));
  await recalcTotals(tx, run.id);
}

export async function createAdvance(
  tx: Tx,
  ctx: SvcCtx,
  input: { employeeId: string; amount: number; date: string; accountId: string; note: string | null },
) {
  const [emp] = await tx
    .select()
    .from(schema.employees)
    .where(and(eq(schema.employees.id, input.employeeId), eq(schema.employees.companyId, ctx.companyId)));
  if (!emp) throw new AppError("errors.notFound");
  const [acc] = await tx.select().from(schema.accounts).where(eq(schema.accounts.id, input.accountId));
  if (!acc) throw new AppError("errors.notFound");
  const accRate = await getRate(tx, ctx.companyId, ctx.baseCurrency, acc.currency, input.date);
  const t = await createTransaction(tx, ctx, {
    type: "expense",
    date: input.date,
    accountId: input.accountId,
    amount: round2(input.amount / accRate),
    categoryId: await systemCategory(tx, ctx.companyId, "salary"),
    description: `Avans: ${emp.fullName}`,
    source: "advance",
    refType: "advance",
  });
  const [adv] = await tx
    .insert(schema.salaryAdvances)
    .values({
      companyId: ctx.companyId,
      employeeId: emp.id,
      date: input.date,
      amount: toDb(input.amount),
      accountId: input.accountId,
      transactionId: t.id,
      note: input.note,
    })
    .returning();
  await tx.update(schema.transactions).set({ refId: adv!.id }).where(eq(schema.transactions.id, t.id));
  return adv!;
}

async function recalcTotals(tx: Tx, runId: string) {
  await tx.execute(sql`
    update payroll_runs r set
      total_gross = coalesce(s.gross, 0), total_advances = coalesce(s.adv, 0), total_charges = coalesce(s.ch, 0),
      total_net = coalesce(s.net, 0), total_paid = coalesce(s.paid, 0)
    from (select sum(gross) gross, sum(advances_deducted) adv, sum(charges_deducted) ch, sum(net) net, sum(paid_amount) paid
          from payroll_items where payroll_run_id = ${runId}) s
    where r.id = ${runId}`);
}
