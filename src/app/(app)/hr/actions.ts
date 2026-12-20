"use server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { tenantAction, zBool, zDate, zId, zNonNeg, zOptId, zOptText, zPos, zText } from "@/lib/action";
import { assertBranch } from "@/lib/services/branches";
import { assertLimit } from "@/lib/services/billing";
import { audit } from "@/lib/services/audit";
import { approvePayrollRun, createAdvance, createPayrollRun, payPayrollRun, updatePayrollItem } from "@/lib/services/payroll";
import { toDb } from "@/lib/money";
import { cancelCharge, createCharge, setChargeConsent } from "@/lib/services/charges";
import { AppError } from "@/lib/errors";

const employeeSchema = z.object({
  fullName: zText(200),
  position: zOptText(120),
  phone: zOptText(30),
  salaryType: z.enum(["monthly", "daily"]),
  salaryAmount: zNonNeg,
  hiredAt: z.string().optional().transform((v) => (v ? v : null)),
  branchId: zOptId,
  fullLiability: zBool,
});

export const createEmployeeAction = tenantAction({ permission: "hr.manage", schema: employeeSchema }, async (input, ctx, tx) => {
  await assertLimit(tx, ctx, "maxEmployees");
  await assertBranch(tx, ctx.companyId, input.branchId);
  const [row] = await tx.insert(schema.employees).values({ companyId: ctx.companyId, ...input, salaryAmount: toDb(input.salaryAmount) }).returning();
  await audit(tx, ctx, "create", "employee", row!.id, input);
});

export const updateEmployeeAction = tenantAction(
  { permission: "hr.manage", schema: employeeSchema.extend({ id: zId, isActive: zBool }) },
  async ({ id, ...input }, ctx, tx) => {
    await assertBranch(tx, ctx.companyId, input.branchId);
    await tx
      .update(schema.employees)
      .set({ ...input, salaryAmount: toDb(input.salaryAmount) })
      .where(and(eq(schema.employees.id, id), eq(schema.employees.companyId, ctx.companyId)));
    await audit(tx, ctx, "update", "employee", id, input);
  },
);

export const createAdvanceAction = tenantAction(
  { permission: "payroll.manage", schema: z.object({ employeeId: zId, amount: zPos, date: zDate, accountId: zId, note: zOptText(300) }) },
  async (input, ctx, tx) => {
    const adv = await createAdvance(tx, ctx, input);
    await audit(tx, ctx, "create", "salary_advance", adv.id, input);
  },
);

export const createPayrollAction = tenantAction(
  {
    permission: "payroll.manage",
    schema: z.object({ title: zText(120), periodStart: zDate, periodEnd: zDate, workingDays: zNonNeg.pipe(z.number().int().max(31)) }),
  },
  async (input, ctx, tx) => {
    if (input.periodEnd < input.periodStart) throw new AppError("errors.validation");
    const run = await createPayrollRun(tx, ctx, input);
    await audit(tx, ctx, "create", "payroll_run", run.id, input);
    return run.id;
  },
);

export const updatePayrollItemAction = tenantAction(
  { permission: "payroll.manage", schema: z.object({ itemId: zId, daysWorked: zNonNeg, bonus: zNonNeg.default(0), deduction: zNonNeg.default(0) }) },
  async (input, ctx, tx) => {
    await updatePayrollItem(tx, ctx, input);
  },
);

export const approvePayrollAction = tenantAction({ permission: "payroll.manage", schema: z.object({ id: zId }) }, async ({ id }, ctx, tx) => {
  await approvePayrollRun(tx, ctx, id);
  await audit(tx, ctx, "approve", "payroll_run", id);
});

export const payPayrollAction = tenantAction(
  { permission: "payroll.manage", schema: z.object({ id: zId, accountId: zId, date: zDate }) },
  async ({ id, accountId, date }, ctx, tx) => {
    await payPayrollRun(tx, ctx, id, accountId, date);
    await audit(tx, ctx, "pay", "payroll_run", id, { accountId, date });
  },
);

export const createChargeAction = tenantAction(
  {
    permission: "payroll.manage",
    schema: z.object({ employeeId: zId, date: zDate, reason: z.enum(["shortage", "defect", "other"]), amount: zPos, consent: zBool, note: zOptText(300) }),
  },
  async (input, ctx, tx) => {
    const c = await createCharge(tx, ctx, input);
    await audit(tx, ctx, "create", "employee_charge", c.id, input);
  },
);

export const setChargeConsentAction = tenantAction(
  { permission: "payroll.manage", schema: z.object({ id: zId }) },
  async ({ id }, ctx, tx) => {
    await setChargeConsent(tx, ctx, id, true);
    await audit(tx, ctx, "consent", "employee_charge", id, {});
  },
);

export const cancelChargeAction = tenantAction(
  { permission: "payroll.manage", schema: z.object({ id: zId }) },
  async ({ id }, ctx, tx) => {
    const amount = await cancelCharge(tx, ctx, id);
    await audit(tx, ctx, "cancel", "employee_charge", id, { amount });
  },
);
