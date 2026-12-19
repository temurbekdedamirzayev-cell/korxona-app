import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { LoginForm } from "../auth-forms";

export const metadata: Metadata = { title: "Login" };

export default async function LoginPage(props: PageProps<"/login">) {
  const t = await getT();
  const sp = await props.searchParams;
  return (
    <div className="space-y-6 animate-in">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{t.auth.loginTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.auth.loginSubtitle}</p>
      </div>
      <LoginForm next={typeof sp.next === "string" ? sp.next : undefined} />
    </div>
  );
}
