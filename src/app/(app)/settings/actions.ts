"use server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { db, schema, withSystem } from "@/db";
import { tenantAction, zBool, zId, zOptText, zText, type ActionResult } from "@/lib/action";
import { AppError } from "@/lib/errors";
import { audit } from "@/lib/services/audit";
import { assertFeature, assertLimit, createCheckout } from "@/lib/services/billing";
import { connectBot, createLinkCode, disconnectBot } from "@/lib/services/telegram";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { requireUser } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { ROLES } from "@/lib/auth/permissions";

export const updateCompanyAction = tenantAction(
  {
    permission: "settings.manage",
    schema: z.object({ name: zText(200), tin: zOptText(20), phone: zOptText(30), address: zOptText(500), timezone: zText(64) }),
  },
  async (input, ctx, tx) => {
    // companies is a global table → system context, explicitly scoped to the active company
    await withSystem((sys) => sys.update(schema.companies).set(input).where(eq(schema.companies.id, ctx.companyId)));
    await audit(tx, ctx, "update", "company", ctx.companyId, input);
  },
);

const ASSIGNABLE = ROLES.filter((r) => r !== "owner");

export const addMemberAction = tenantAction(
  {
    permission: "members.manage",
    schema: z.object({ email: z.string().trim().toLowerCase().email(), name: zText(160), role: z.enum(ASSIGNABLE as [string, ...string[]]) }),
  },
  async ({ email, name, role }, ctx, tx) => {
    await assertLimit(tx, ctx, "maxUsers");
    const t = await getT();
    let tempPassword: string | null = null;
    let [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (!user) {
      tempPassword = randomBytes(9).toString("base64url");
      [user] = await db.insert(schema.users).values({ email, name, passwordHash: await hashPassword(tempPassword) }).returning();
    }
    const [exists] = await tx
      .select()
      .from(schema.memberships)
      .where(and(eq(schema.memberships.companyId, ctx.companyId), eq(schema.memberships.userId, user!.id)));
    if (exists) throw new AppError("settings.memberExists");
    await tx.insert(schema.memberships).values({ companyId: ctx.companyId, userId: user!.id, role: role as "admin" });
    await audit(tx, ctx, "add", "member", user!.id, { email, role });
    return { ok: true as const, message: tempPassword ? `${t.settings.tempPassword}: ${tempPassword}` : t.common.saved, data: { tempPassword } };
  },
);

export const updateMemberRoleAction = tenantAction(
  { permission: "members.manage", schema: z.object({ id: zId, role: z.enum(ASSIGNABLE as [string, ...string[]]) }) },
  async ({ id, role }, ctx, tx) => {
    const [m] = await tx.select().from(schema.memberships).where(and(eq(schema.memberships.id, id), eq(schema.memberships.companyId, ctx.companyId)));
    if (!m) throw new AppError("errors.notFound");
    if (m.role === "owner") throw new AppError("settings.cannotRemoveOwner");
    await tx.update(schema.memberships).set({ role: role as "admin" }).where(eq(schema.memberships.id, id));
    await audit(tx, ctx, "role", "member", m.userId, { from: m.role, to: role });
  },
);

export const removeMemberAction = tenantAction({ permission: "members.manage", schema: z.object({ id: zId }) }, async ({ id }, ctx, tx) => {
  const [m] = await tx.select().from(schema.memberships).where(and(eq(schema.memberships.id, id), eq(schema.memberships.companyId, ctx.companyId)));
  if (!m) throw new AppError("errors.notFound");
  if (m.role === "owner") throw new AppError("settings.cannotRemoveOwner");
  await tx.delete(schema.memberships).where(eq(schema.memberships.id, id));
  await tx.delete(schema.telegramLinks).where(and(eq(schema.telegramLinks.companyId, ctx.companyId), eq(schema.telegramLinks.userId, m.userId)));
  await audit(tx, ctx, "remove", "member", m.userId);
});

export const checkoutAction = tenantAction(
  { permission: "billing.manage", schema: z.object({ planId: zId, cycle: z.enum(["monthly", "yearly"]) }), write: false },
  async ({ planId, cycle }, ctx, tx) => {
    const t = await getT();
    const res = await withSystem((sys) => createCheckout(sys, ctx.companyId, planId, cycle));
    await audit(tx, ctx, "checkout", "billing_payment", res.payment.id, { planId, cycle, provider: res.payment.provider });
    return { ok: true as const, message: res.autoPaid ? t.common.saved : t.billing.pendingPayment, data: { redirectUrl: res.redirectUrl } };
  },
);

export const connectTelegramAction = tenantAction(
  { permission: "telegram.manage", schema: z.object({ token: z.string().trim().regex(/^\d+:[\w-]{30,}$/) }) },
  async ({ token }, ctx, tx) => {
    assertFeature(ctx, "telegram");
    const bot = await connectBot(tx, ctx.companyId, token).catch((e: Error) => {
      throw new AppError("errors.generic", e.message.slice(0, 120));
    });
    await audit(tx, ctx, "connect", "telegram_bot", bot.id, { username: bot.botUsername });
  },
);

export const disconnectTelegramAction = tenantAction({ permission: "telegram.manage", schema: z.object({}) }, async (_i, ctx, tx) => {
  await disconnectBot(tx, ctx.companyId);
  await audit(tx, ctx, "disconnect", "telegram_bot", null);
});

export const toggleDailyReportAction = tenantAction({ permission: "telegram.manage", schema: z.object({ enabled: zBool }) }, async ({ enabled }, ctx, tx) => {
  await tx.update(schema.telegramBots).set({ dailyReport: enabled }).where(eq(schema.telegramBots.companyId, ctx.companyId));
});

/** Any member may link their own Telegram account (permissions are checked per command). */
export const telegramLinkCodeAction = tenantAction({ permission: "dashboard.view", schema: z.object({}), write: false }, async (_i, ctx, tx) => {
  const code = await createLinkCode(tx, ctx.companyId, ctx.userId);
  return { ok: true as const, data: { code } };
});

export async function changePasswordAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = z.object({ current: z.string().min(1), next: z.string().min(8).max(200) }).safeParse({ current: fd.get("current"), next: fd.get("next") });
  if (!parsed.success) return { ok: false, error: t.auth.passwordHint, fieldErrors: { next: [t.auth.passwordHint] } };
  if (!(await verifyPassword(parsed.data.current, user.passwordHash))) return { ok: false, error: t.auth.invalidCredentials, fieldErrors: { current: [t.auth.invalidCredentials] } };
  await db.update(schema.users).set({ passwordHash: await hashPassword(parsed.data.next) }).where(eq(schema.users.id, user.id));
  // revoke every other session
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
  const { createSession } = await import("@/lib/auth/session");
  await createSession(user.id);
  await withSystem((tx) => audit(tx, { companyId: null, userId: user.id }, "change_password", "user", user.id));
  return { ok: true, message: t.common.saved };
}
