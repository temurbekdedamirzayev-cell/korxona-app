import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, toDb } from "@/lib/money";
import type { SvcCtx } from "./accounting";
import { assertBranch } from "./branches";
import { nextNumber } from "./counters";

/**
 * Recovering damage from employees, following the Labour Code of Uzbekistan:
 *  - art. 340: without a full-liability contract an employee answers up to the average monthly wage;
 *  - art. 341–342: with a written full-liability contract, for the whole damage;
 *  - art. 269: a damage is deducted from the wage only with the employee's written consent
 *    (otherwise it stays open until the employee agrees, pays, or a court decides);
 *  - art. 270: all deductions of one payment together may not exceed 50 % of the wage accrued.
 */
export const MAX_DEDUCTION_SHARE = 0.5;
/** working days used to turn a daily rate into a monthly wage when there is no payroll history yet */
const DAYS_PER_MONTH = 22;

export type ChargeReason = "shortage" | "defect" | "other";

export const chargeRemaining = (c: { amount: string; deducted: string; cancelled: string }) =>
  round2(num(c.amount) - num(c.deducted) - num(c.cancelled));

/** Average monthly wage: mean gross of the last six approved payrolls, else the contractual salary. */
export async function averageMonthlyWage(tx: Tx, companyId: string, employeeId: string) {
  const res = await tx.execute<{ avg: string | null; n: string }>(sql`
    select avg(gross) avg, count(*) n from (
      select pi.gross from payroll_items pi join payroll_runs pr on pr.id = pi.payroll_run_id
      where pi.company_id = ${companyId} and pi.employee_id = ${employeeId} and pr.status in ('approved','paid')
      order by pr.period_end desc limit 6) x`);
  if (Number(res.rows[0]!.n) > 0) return round2(num(res.rows[0]!.avg));
  const [e] = await tx
    .select({ type: schema.employees.salaryType, amount: schema.employees.salaryAmount })
    .from(schema.employees)
    .where(and(eq(schema.employees.id, employeeId), eq(schema.employees.companyId, companyId)));
  if (!e) return 0;
  return round2(e.type === "daily" ? num(e.amount) * DAYS_PER_MONTH : num(e.amount));
}

export type ChargeInput = {
  employeeId: string;
  date: string;
  reason: ChargeReason;
  amount: number;
  consent: boolean;
  branchId?: string | null;
  checkId?: string | null;
  note: string | null;
};

export async function createCharge(tx: Tx, ctx: SvcCtx, input: ChargeInput) {
  const amount = round2(input.amount);
  if (!(amount > 0)) throw new AppError("errors.validation");
  const [emp] = await tx
    .select()
    .from(schema.employees)
    .where(and(eq(schema.employees.id, input.employeeId), eq(schema.employees.companyId, ctx.companyId)));
  if (!emp) throw new AppError("errors.notFound");
  if (!emp.isActive) throw new AppError("charges.inactive", emp.fullName);
  if (!emp.fullLiability) {
    const limit = await averageMonthlyWage(tx, ctx.companyId, emp.id);
    if (amount > limit + 0.005) throw new AppError("charges.liabilityLimit", `${emp.fullName}: ${limit.toFixed(2)}`);
  }
  const branchId = input.branchId !== undefined ? input.branchId : emp.branchId;
  await assertBranch(tx, ctx.companyId, branchId ?? null);
  const number = await nextNumber(tx, ctx.companyId, "charge");
  const [c] = await tx
    .insert(schema.employeeCharges)
    .values({
      companyId: ctx.companyId,
      number,
      employeeId: emp.id,
      branchId: branchId ?? null,
      date: input.date,
      reason: input.reason,
      amount: toDb(amount),
      consent: input.consent,
      checkId: input.checkId ?? null,
      note: input.note,
      createdBy: ctx.userId,
    })
    .returning();
  return c!;
}

async function lockCharge(tx: Tx, companyId: string, id: string) {
  const [c] = await tx
    .select()
    .from(schema.employeeCharges)
    .where(and(eq(schema.employeeCharges.id, id), eq(schema.employeeCharges.companyId, companyId)))
    .for("update");
  if (!c) throw new AppError("errors.notFound");
  return c;
}

/** The employee signed (or withdrew) the written consent to deduct the damage from the wage. */
export async function setChargeConsent(tx: Tx, ctx: SvcCtx, id: string, consent: boolean) {
  const c = await lockCharge(tx, ctx.companyId, id);
  if (chargeRemaining(c) <= 0) throw new AppError("charges.closed");
  await tx.update(schema.employeeCharges).set({ consent }).where(eq(schema.employeeCharges.id, c.id));
}

/** Forgives what is still open; what was already deducted stays. */
export async function cancelCharge(tx: Tx, ctx: SvcCtx, id: string) {
  const c = await lockCharge(tx, ctx.companyId, id);
  const rest = chargeRemaining(c);
  if (rest <= 0) throw new AppError("charges.closed");
  await tx
    .update(schema.employeeCharges)
    .set({ cancelled: toDb(round2(num(c.cancelled) + rest)) })
    .where(eq(schema.employeeCharges.id, c.id));
  return rest;
}

/** Consented charges still open on `upTo`, oldest first. */
export async function deductibleCharges(tx: Tx, companyId: string, employeeId: string, upTo: string, lock = false) {
  const q = tx
    .select()
    .from(schema.employeeCharges)
    .where(
      and(
        eq(schema.employeeCharges.companyId, companyId),
        eq(schema.employeeCharges.employeeId, employeeId),
        eq(schema.employeeCharges.consent, true),
        sql`${schema.employeeCharges.date} <= ${upTo}`,
        sql`${schema.employeeCharges.amount} - ${schema.employeeCharges.deducted} - ${schema.employeeCharges.cancelled} > 0`,
      ),
    )
    .orderBy(asc(schema.employeeCharges.date), asc(schema.employeeCharges.number));
  return lock ? q.for("update") : q;
}

/** Splits `room` over the charges oldest first; a charge can be deducted in parts over several payrolls. */
export function allocateCharges<T extends { id: string; amount: string; deducted: string; cancelled: string }>(charges: T[], room: number) {
  const alloc: { charge: T; amount: number }[] = [];
  let left = round2(Math.max(0, room));
  for (const c of charges) {
    if (left <= 0) break;
    const a = round2(Math.min(left, chargeRemaining(c)));
    if (a <= 0) continue;
    alloc.push({ charge: c, amount: a });
    left = round2(left - a);
  }
  return { alloc, sum: round2(alloc.reduce((s, x) => s + x.amount, 0)) };
}

/** What may still be deducted for damages from one payment (art. 270), after other deductions. */
export function deductionRoom(gross: number, otherDeductions: number, payable: number) {
  return round2(Math.max(0, Math.min(gross * MAX_DEDUCTION_SHARE - otherDeductions, payable)));
}
