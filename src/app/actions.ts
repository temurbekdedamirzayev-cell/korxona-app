"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { COMPANY_COOKIE, destroySession } from "@/lib/auth/session";
import { getCurrentUser, isMember } from "@/lib/auth/context";
import { LOCALE_COOKIE, isLocale } from "@/lib/i18n";

export async function setLocaleAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const user = await getCurrentUser();
  if (user) await db.update(schema.users).set({ locale }).where(eq(schema.users.id, user.id));
}

export async function switchCompanyAction(companyId: string) {
  const user = await getCurrentUser();
  if (!user || !(await isMember(user.id, companyId))) return;
  (await cookies()).set(COMPANY_COOKIE, companyId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/dashboard");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}
