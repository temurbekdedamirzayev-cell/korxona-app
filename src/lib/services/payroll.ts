import "server-only";
import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, toDb } from "@/lib/money";
import { accountBalances, createTransaction, systemCategory, type SvcCtx } from "./accounting";
import { getRate } from "./rates";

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
    const adv = pickAdvances(await pendingAdvances(tx, ctx.companyId, e.id, input.periodEnd), gross);
    await tx.insert(schema.payrollItems).values({
      companyId: ctx.companyId,
      payrollRunId: run!.id,
      employeeId: e.id,
      branchId: e.branchId,
      salaryType: e.salaryType,
      salaryAmount: e.salaryAmount,
      daysWorked: String(input.workingDays),
      gross: toDb(gross),
      advancesDeducted: toDb(adv.sum),
      net: toDb(round2(gross - adv.sum)),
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
  const payable = Math.max(0, gross - input.deduction);
  const adv = pickAdvances(await pendingAdvances(tx, ctx.companyId, item.employeeId, run.periodEnd), payable);
  await tx
    .update(schema.payrollItems)
    .set({
      daysWorked: String(input.daysWorked),
      bonus: toDb(input.bonus),
      deduction: toDb(input.deduction),
      gross: toDb(gross),
      advancesDeducted: toDb(adv.sum),
      net: toDb(round2(payable - adv.sum)),
    })
    .where(eq(schema.payrollItems.id, item.id));
  await recalcTotals(tx, run.id);
}

/** Locks in the advance deductions — from here on the run is immutable. */
export async function approvePayrollRun(tx: Tx, ctx: SvcCtx, runId: string) {
  const run = await getRun(tx, ctx.companyId, runId);
  if (run.status !== "draft") throw new AppError("errors.forbidden");
  const items = await tx.select().from(schema.payrollItems).where(eq(schema.payrollItems.payrollRunId, run.id));
  for (const item of items) {
    const payable = Math.max(0, num(item.gross) - num(item.deduction));
    const adv = pickAdvances(await pendingAdvances(tx, ctx.companyId, item.employeeId, run.periodEnd), payable);
    for (const a of adv.picked) {
      await tx.update(schema.salaryAdvances).set({ payrollItemId: item.id }).where(eq(schema.salaryAdvances.id, a.id));
    }
    await tx
      .update(schema.payrollItems)
      .set({ advancesDeducted: toDb(adv.sum), net: toDb(round2(payable - adv.sum)) })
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
      total_gross = coalesce(s.gross, 0), total_advances = coalesce(s.adv, 0),
      total_net = coalesce(s.net, 0), total_paid = coalesce(s.paid, 0)
    from (select sum(gross) gross, sum(advances_deducted) adv, sum(net) net, sum(paid_amount) paid
          from payroll_items where payroll_run_id = ${runId}) s
    where r.id = ${runId}`);
}
