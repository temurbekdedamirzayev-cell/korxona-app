import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { and, eq } from "drizzle-orm";
import { withSystem, schema } from "@/db";
import { getSession, COMPANY_COOKIE } from "./session";
import { ROLE_PERMISSIONS, type Permission, type Role } from "./permissions";
import { subscriptionState } from "@/lib/services/billing-state";
import { AppError } from "@/lib/errors";

export const getCurrentUser = cache(async () => (await getSession())?.user ?? null);

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export const getMemberships = cache(async (userId: string) =>
  withSystem((tx) =>
    tx
      .select({
        companyId: schema.companies.id,
        name: schema.companies.name,
        role: schema.memberships.role,
        isActive: schema.companies.isActive,
      })
      .from(schema.memberships)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.memberships.companyId))
      .where(eq(schema.memberships.userId, userId))
      .orderBy(schema.companies.name),
  ),
);

export type CompanyContext = Awaited<ReturnType<typeof loadContext>>;

async function loadContext() {
  const user = await requireUser();
  const memberships = (await getMemberships(user.id)).filter((m) => m.isActive);
  if (memberships.length === 0) redirect("/onboarding");

  const wanted = (await cookies()).get(COMPANY_COOKIE)?.value;
  const membership = memberships.find((m) => m.companyId === wanted) ?? memberships[0]!;

  const data = await withSystem(async (tx) => {
    const [company] = await tx.select().from(schema.companies).where(eq(schema.companies.id, membership.companyId));
    const [sub] = await tx
      .select({ subscription: schema.subscriptions, plan: schema.plans })
      .from(schema.subscriptions)
      .innerJoin(schema.plans, eq(schema.plans.id, schema.subscriptions.planId))
      .where(eq(schema.subscriptions.companyId, membership.companyId));
    return { company: company!, sub };
  });

  const role = membership.role as Role;
  const state = subscriptionState(data.sub?.subscription);
  return {
    user,
    userId: user.id,
    company: data.company,
    companyId: data.company.id,
    baseCurrency: data.company.baseCurrency,
    role,
    memberships,
    permissions: ROLE_PERMISSIONS[role],
    subscription: data.sub?.subscription ?? null,
    plan: data.sub?.plan ?? null,
    subState: state,
    readOnly: state.readOnly && !user.isSuperAdmin,
  };
}

/** Resolves the active company for the signed-in user (redirects if none). */
export const getCompanyContext = cache(loadContext);

export function hasPermission(ctx: CompanyContext, p: Permission) {
  return ctx.permissions.has(p);
}

/** For pages: redirect away when the role lacks the permission. */
export async function requirePagePermission(p: Permission) {
  const ctx = await getCompanyContext();
  if (!ctx.permissions.has(p)) redirect("/dashboard?denied=1");
  return ctx;
}

/** For actions/services: throw a user-visible error. */
export function assertPermission(ctx: CompanyContext, p: Permission) {
  if (!ctx.permissions.has(p)) throw new AppError("errors.forbidden");
}

export async function requireSuperAdmin() {
  const user = await requireUser();
  if (!user.isSuperAdmin) redirect("/dashboard");
  return user;
}

export async function isMember(userId: string, companyId: string) {
  const rows = await withSystem((tx) =>
    tx
      .select({ id: schema.memberships.id })
      .from(schema.memberships)
      .where(and(eq(schema.memberships.userId, userId), eq(schema.memberships.companyId, companyId))),
  );
  return rows.length > 0;
}
