import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { RegisterForm } from "../auth-forms";

export const metadata: Metadata = { title: "Register" };

export default async function RegisterPage() {
  const t = await getT();
  return (
    <div className="space-y-6 animate-in">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{t.auth.registerTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.auth.registerSubtitle}</p>
      </div>
      <RegisterForm />
    </div>
  );
}
