"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema, withSystem } from "@/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { COMPANY_COOKIE, clientIp, createSession } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/context";
import { rateLimit } from "@/lib/rate-limit";
import { getLocale, getT } from "@/lib/i18n/server";
import { createCompany } from "@/lib/services/company";
import { audit } from "@/lib/services/audit";
import { formToObject, type ActionResult } from "@/lib/action";

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(200), next: z.string().optional() });

let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= hashPassword("timing-equaliser"));

const safeNext = (n: string | undefined, fallback: string) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : fallback);

export async function loginAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const t = await getT();
  const parsed = loginSchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: t.auth.invalidCredentials };
  const ip = (await clientIp()) ?? "unknown";
  if (!rateLimit(`login:${ip}`, 20, 10 * 60_000) || !rateLimit(`login:${parsed.data.email}`, 8, 10 * 60_000))
    return { ok: false, error: t.auth.tooManyAttempts };

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email));
  // constant-ish time: always run bcrypt
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok || !user.isActive) return { ok: false, error: t.auth.invalidCredentials };

  await createSession(user.id);
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  await withSystem((tx) => audit(tx, { companyId: null, userId: user.id, ip }, "login", "user", user.id));
  redirect(safeNext(parsed.data.next, user.isSuperAdmin ? "/admin" : "/dashboard"));
}

const registerSchema = z.object({
  name: z.string().trim().min(2).max(160),
  companyName: z.string().trim().min(2).max(200),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8).max(200),
});

export async function registerAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const t = await getT();
  const locale = await getLocale();
  const parsed = registerSchema.safeParse(formToObject(fd));
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const i of parsed.error.issues) (fieldErrors[String(i.path[0])] ??= []).push(i.path[0] === "password" ? t.auth.passwordHint : i.message);
    return { ok: false, error: t.errors.validation, fieldErrors };
  }
  const ip = (await clientIp()) ?? "unknown";
  if (!rateLimit(`register:${ip}`, 5, 60 * 60_000)) return { ok: false, error: t.auth.tooManyAttempts };

  const { name, email, password, companyName } = parsed.data;
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (exists) return { ok: false, error: t.auth.emailTaken, fieldErrors: { email: [t.auth.emailTaken] } };

  const passwordHash = await hashPassword(password);
  const { user, company } = await withSystem(async (tx) => {
    const [user] = await tx.insert(schema.users).values({ name, email, passwordHash, locale }).returning();
    const company = await createCompany(tx, { name: companyName, ownerId: user!.id, locale });
    await audit(tx, { companyId: company.id, userId: user!.id, ip }, "register", "company", company.id);
    return { user: user!, company };
  });
  await createSession(user.id);
  (await cookies()).set(COMPANY_COOKIE, company.id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 31536000 });
  redirect("/dashboard?welcome=1");
}

const companySchema = z.object({
  name: z.string().trim().min(2).max(200),
  baseCurrency: z.string().regex(/^[A-Z]{3}$/).default("UZS"),
  tin: z.string().trim().max(20).optional(),
});

/** Creates an additional company for the signed-in user (they become its owner). */
export async function createCompanyAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const t = await getT();
  const user = await requireUser();
  const parsed = companySchema.safeParse(formToObject(fd));
  if (!parsed.success) return { ok: false, error: t.errors.validation };
  const locale = await getLocale();
  const company = await withSystem(async (tx) => {
    const c = await createCompany(tx, { ...parsed.data, tin: parsed.data.tin || null, ownerId: user.id, locale });
    await audit(tx, { companyId: c.id, userId: user.id, ip: await clientIp() }, "create", "company", c.id);
    return c;
  });
  (await cookies()).set(COMPANY_COOKIE, company.id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 31536000 });
  redirect("/dashboard?welcome=1");
}
