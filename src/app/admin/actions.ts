"use server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { adminAction } from "@/lib/admin-action";
import { zBool, zId, zNonNeg } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { markPaymentPaid } from "@/lib/services/billing";

const DAY = 86_400_000;

export const extendSubscriptionAction = adminAction(
  "extend",
  z.object({ companyId: zId, days: z.coerce.number().int().min(1).max(3650) }),
  async ({ companyId, days }, tx) => {
    const [sub] = await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.companyId, companyId)).for("update");
    if (!sub) throw new AppError("errors.notFound");
    const now = new Date();
    if (sub.status === "trialing" && sub.trialEndsAt && sub.trialEndsAt > now) {
      await tx.update(schema.subscriptions).set({ trialEndsAt: new Date(sub.trialEndsAt.getTime() + days * DAY), updatedAt: now }).where(eq(schema.subscriptions.id, sub.id));
    } else {
      const base = sub.currentPeriodEnd && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
      await tx
        .update(schema.subscriptions)
        .set({ status: "active", currentPeriodStart: sub.currentPeriodStart ?? now, currentPeriodEnd: new Date(base.getTime() + days * DAY), updatedAt: now })
        .where(eq(schema.subscriptions.id, sub.id));
    }
    return { companyId, entityId: sub.id };
  },
);

export const changePlanAction = adminAction("changePlan", z.object({ companyId: zId, planId: zId }), async ({ companyId, planId }, tx) => {
  await tx.update(schema.subscriptions).set({ planId, updatedAt: new Date() }).where(eq(schema.subscriptions.companyId, companyId));
  return { companyId };
});

export const setCompanyActiveAction = adminAction("setActive", z.object({ companyId: zId, active: zBool }), async ({ companyId, active }, tx) => {
  await tx.update(schema.companies).set({ isActive: active }).where(eq(schema.companies.id, companyId));
  return { companyId, entityId: companyId };
});

export const markPaidAction = adminAction("markPaid", z.object({ paymentId: zId }), async ({ paymentId }, tx) => {
  const [p] = await tx.select().from(schema.billingPayments).where(eq(schema.billingPayments.id, paymentId));
  if (!p) throw new AppError("errors.notFound");
  await markPaymentPaid(tx, paymentId, `manual-${Date.now()}`);
  return { companyId: p.companyId, entityId: paymentId };
});

export const updatePlanAction = adminAction(
  "updatePlan",
  z.object({
    planId: zId,
    priceMonthly: zNonNeg,
    priceYearly: zNonNeg,
    maxUsers: z.string().optional(),
    maxEmployees: z.string().optional(),
    maxProducts: z.string().optional(),
    ai: zBool,
    telegram: zBool,
    isActive: zBool,
  }),
  async (i, tx) => {
    const lim = (v?: string) => (v && v.trim() !== "" ? Math.max(0, parseInt(v, 10) || 0) : null);
    await tx
      .update(schema.plans)
      .set({
        priceMonthly: String(i.priceMonthly),
        priceYearly: String(i.priceYearly),
        isActive: i.isActive,
        limits: { maxUsers: lim(i.maxUsers), maxEmployees: lim(i.maxEmployees), maxProducts: lim(i.maxProducts), ai: i.ai, telegram: i.telegram },
      })
      .where(eq(schema.plans.id, i.planId));
    return { entityId: i.planId };
  },
);

export const setSuperAdminAction = adminAction("setSuperAdmin", z.object({ userId: zId, value: zBool }), async ({ userId, value }, tx) => {
  await tx.update(schema.users).set({ isSuperAdmin: value }).where(eq(schema.users.id, userId));
  return { entityId: userId };
});
