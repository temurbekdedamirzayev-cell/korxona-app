import "server-only";
import { and, count, eq } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import type { PlanLimits } from "@/db/schema";
import { AppError } from "@/lib/errors";

export const TRIAL_DAYS = 14;
const DAY = 86_400_000;

export const DEFAULT_PLANS: {
  code: string;
  name: string;
  priceMonthly: string;
  priceYearly: string;
  limits: PlanLimits;
  sortOrder: number;
}[] = [
  {
    code: "start",
    name: "Start",
    priceMonthly: "149000",
    priceYearly: "1490000",
    limits: { maxUsers: 2, maxEmployees: 10, maxProducts: 200, ai: false, telegram: true },
    sortOrder: 1,
  },
  {
    code: "business",
    name: "Business",
    priceMonthly: "349000",
    priceYearly: "3490000",
    limits: { maxUsers: 10, maxEmployees: 100, maxProducts: 5000, ai: true, telegram: true },
    sortOrder: 2,
  },
  {
    code: "enterprise",
    name: "Enterprise",
    priceMonthly: "899000",
    priceYearly: "8990000",
    limits: { maxUsers: null, maxEmployees: null, maxProducts: null, ai: true, telegram: true },
    sortOrder: 3,
  },
];

/** New companies get the Business plan on a free trial. */
export async function startTrial(tx: Tx, companyId: string) {
  const [plan] = await tx.select().from(schema.plans).where(eq(schema.plans.code, "business"));
  if (!plan) throw new Error("Plans are not seeded — run `npm run db:seed`");
  const now = new Date();
  await tx.insert(schema.subscriptions).values({
    companyId,
    planId: plan.id,
    status: "trialing",
    trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * DAY),
    currentPeriodStart: now,
    currentPeriodEnd: null,
  });
}

export function addPeriod(from: Date, cycle: "monthly" | "yearly") {
  const d = new Date(from);
  if (cycle === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
}

/**
 * Payment provider contract. Real gateways (Payme, Click, Uzum, Stripe) implement
 * `checkout` (returns a redirect URL) and call `markPaymentPaid` from their webhook
 * route after verifying the signature: /api/billing/webhook/[provider].
 */
export interface PaymentProvider {
  code: string;
  checkout(payment: typeof schema.billingPayments.$inferSelect): Promise<{ redirectUrl: string | null; autoPaid: boolean }>;
}

const providers: Record<string, PaymentProvider> = {
  /** development: payment is confirmed immediately */
  demo: { code: "demo", checkout: async () => ({ redirectUrl: null, autoPaid: true }) },
  /** bank transfer / invoice — the super admin confirms it in /admin */
  manual: { code: "manual", checkout: async () => ({ redirectUrl: null, autoPaid: false }) },
};

export function getProvider(code = process.env.BILLING_PROVIDER ?? "manual") {
  return providers[code] ?? providers.manual!;
}

export async function createCheckout(tx: Tx, companyId: string, planId: string, cycle: "monthly" | "yearly") {
  const [plan] = await tx.select().from(schema.plans).where(and(eq(schema.plans.id, planId), eq(schema.plans.isActive, true)));
  const [sub] = await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.companyId, companyId));
  if (!plan || !sub) throw new AppError("errors.notFound");
  const provider = getProvider();
  const [payment] = await tx
    .insert(schema.billingPayments)
    .values({
      companyId,
      subscriptionId: sub.id,
      planId: plan.id,
      billingCycle: cycle,
      amount: cycle === "monthly" ? plan.priceMonthly : plan.priceYearly,
      currency: plan.currency,
      provider: provider.code,
    })
    .returning();
  const res = await provider.checkout(payment!);
  if (res.autoPaid) await markPaymentPaid(tx, payment!.id, `demo-${payment!.id.slice(0, 8)}`);
  return { payment: payment!, ...res };
}

/** Idempotent: activates/extends the subscription for a confirmed payment. */
export async function markPaymentPaid(tx: Tx, paymentId: string, providerRef?: string) {
  const [p] = await tx.select().from(schema.billingPayments).where(eq(schema.billingPayments.id, paymentId)).for("update");
  if (!p || p.status === "paid") return;
  const [sub] = await tx.select().from(schema.subscriptions).where(eq(schema.subscriptions.id, p.subscriptionId)).for("update");
  if (!sub) return;
  const now = new Date();
  const stillPaid = sub.status === "active" && sub.currentPeriodEnd && sub.currentPeriodEnd > now && sub.planId === p.planId;
  const start = stillPaid ? sub.currentPeriodEnd! : now;
  await tx
    .update(schema.subscriptions)
    .set({
      planId: p.planId,
      status: "active",
      billingCycle: p.billingCycle,
      currentPeriodStart: stillPaid ? sub.currentPeriodStart : now,
      currentPeriodEnd: addPeriod(start, p.billingCycle),
      cancelAtPeriodEnd: false,
      updatedAt: now,
    })
    .where(eq(schema.subscriptions.id, sub.id));
  await tx
    .update(schema.billingPayments)
    .set({ status: "paid", paidAt: now, providerRef: providerRef ?? p.providerRef })
    .where(eq(schema.billingPayments.id, p.id));
}

type LimitKey = "maxUsers" | "maxEmployees" | "maxProducts";

/** Throws when creating one more entity would exceed the plan. */
export async function assertLimit(
  tx: Tx,
  ctx: { companyId: string; plan: { limits: PlanLimits } | null },
  key: LimitKey,
) {
  const limit = ctx.plan?.limits[key];
  if (limit == null) return;
  const table = { maxUsers: schema.memberships, maxEmployees: schema.employees, maxProducts: schema.products }[key];
  const [row] = await tx.select({ c: count() }).from(table).where(eq(table.companyId, ctx.companyId));
  if ((row?.c ?? 0) >= limit) throw new AppError("billing.limitReached");
}

export function assertFeature(ctx: { plan: { limits: PlanLimits } | null }, feature: "ai" | "telegram") {
  if (!ctx.plan?.limits[feature]) throw new AppError("billing.featureLocked");
}
