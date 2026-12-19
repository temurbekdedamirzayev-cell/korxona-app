import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { ArrowRight, Bot, Boxes, Check, Coins, Send, ShieldCheck, Users } from "lucide-react";
import { schema, withSystem } from "@/db";
import { getCurrentUser } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { cn } from "@/lib/utils";

export default async function Landing() {
  const [t, locale, user] = await Promise.all([getT(), getLocale(), getCurrentUser()]);
  const plans = await withSystem((tx) => tx.select().from(schema.plans).where(eq(schema.plans.isActive, true)).orderBy(asc(schema.plans.sortOrder))).catch(() => []);
  const L = t.landing;
  const features = [
    { icon: Coins, title: L.f1, text: L.f1d },
    { icon: Boxes, title: L.f2, text: L.f2d },
    { icon: Users, title: L.f3, text: L.f3d },
    { icon: Bot, title: L.f4, text: L.f4d },
    { icon: Send, title: L.f5, text: L.f5d },
    { icon: ShieldCheck, title: L.f6, text: L.f6d },
  ];
  const lim = (v: number | null) => (v == null ? t.billing.limits.unlimited : String(v));
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/70 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4">
          <Logo />
          <div className="ml-auto flex items-center gap-1">
            <LocaleSwitcher compact />
            <ThemeToggle />
            {user ? (
              <Button asChild className="ml-2"><Link href="/dashboard">{t.nav.dashboard}</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost" className="ml-2"><Link href="/login">{t.auth.login}</Link></Button>
                <Button asChild><Link href="/register">{L.cta}</Link></Button>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklch,var(--primary)_22%,transparent),transparent)]" />
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-20 text-center md:pt-28">
          <h1 className="animate-in mx-auto max-w-3xl text-4xl font-semibold tracking-tight md:text-6xl">{L.heroTitle}</h1>
          <p className="animate-in mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">{L.heroText}</p>
          <div className="animate-in mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg"><Link href={user ? "/dashboard" : "/register"}>{L.cta}<ArrowRight /></Link></Button>
            {!user && <Button asChild size="lg" variant="outline"><Link href="/login">{t.auth.login}</Link></Button>}
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{t.auth.registerSubtitle}</p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="mb-10 text-center text-3xl font-semibold tracking-tight">{L.features}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <Card key={f.title} className="p-6 transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="mb-4 grid size-10 place-items-center rounded-lg bg-primary/10 text-primary"><f.icon className="size-5" /></div>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
            </Card>
          ))}
        </div>
      </section>

      {plans.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="mb-10 text-center text-3xl font-semibold tracking-tight">{L.pricing}</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((p) => {
              const featured = p.code === "business";
              return (
                <Card key={p.id} className={cn("flex flex-col p-6", featured && "border-primary shadow-xl shadow-primary/10")}>
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  <div className="mt-3"><span className="text-3xl font-semibold tabular">{formatMoney(p.priceMonthly, p.currency, locale)}</span> <span className="text-sm text-muted-foreground">{t.billing.perMonth}</span></div>
                  <ul className="my-6 grid gap-2 text-sm">
                    <li className="flex gap-2"><Check className="size-4 text-success" />{t.billing.limits.users}: {lim(p.limits.maxUsers)}</li>
                    <li className="flex gap-2"><Check className="size-4 text-success" />{t.billing.limits.employees}: {lim(p.limits.maxEmployees)}</li>
                    <li className="flex gap-2"><Check className="size-4 text-success" />{t.billing.limits.products}: {lim(p.limits.maxProducts)}</li>
                    {p.limits.ai && <li className="flex gap-2"><Check className="size-4 text-success" />{t.billing.limits.ai}</li>}
                    {p.limits.telegram && <li className="flex gap-2"><Check className="size-4 text-success" />{t.billing.limits.telegram}</li>}
                  </ul>
                  <Button asChild className="mt-auto" variant={featured ? "default" : "outline"}><Link href="/register">{L.cta}</Link></Button>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">© {new Date().getFullYear()} Korxona</footer>
    </div>
  );
}
