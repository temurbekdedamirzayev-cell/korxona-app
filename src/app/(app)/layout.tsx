import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { AlertTriangle, Sparkles } from "lucide-react";
import { schema, withTenant } from "@/db";
import { getCompanyContext } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { fmt } from "@/lib/i18n";
import { buildNav } from "@/components/shell/nav";
import { MobileNav, Sidebar } from "@/components/shell/sidebar";
import { CompanySwitcher } from "@/components/shell/company-switcher";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu } from "@/components/shell/user-menu";
import { Notifications } from "@/components/shell/notifications";
import { Badge } from "@/components/ui/badge";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const [ctx, t] = await Promise.all([getCompanyContext(), getT()]);
  const nav = buildNav(t, ctx.permissions, ctx.user.isSuperAdmin);
  const notifications = await withTenant(ctx.companyId, (tx) =>
    tx
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.companyId, ctx.companyId))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(8),
  );
  const s = ctx.subState;

  return (
    <div className="flex min-h-screen">
      <Sidebar
        groups={nav}
        footer={
          ctx.plan && (
            <Link href="/settings/billing" className="flex items-center justify-between rounded-lg bg-gradient-to-r from-primary/10 to-transparent px-3 py-2.5 text-sm transition hover:from-primary/15">
              <span className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-primary" />{ctx.plan.name}</span>
              <Badge variant={s.status === "active" ? "success" : s.status === "trialing" ? "default" : "destructive"}>
                {s.status === "trialing" ? `${s.daysLeft} ${t.admin.days}` : t.billing.statuses[s.status]}
              </Badge>
            </Link>
          )
        }
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <MobileNav groups={nav} />
          <CompanySwitcher current={{ id: ctx.companyId, name: ctx.company.name, role: ctx.role }} companies={ctx.memberships} />
          <div className="ml-auto flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
            <Notifications items={notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))} />
            <div className="ml-1"><UserMenu name={ctx.user.name} email={ctx.user.email} isSuperAdmin={ctx.user.isSuperAdmin} /></div>
          </div>
        </header>
        {ctx.readOnly && (
          <div className="flex items-center gap-2 border-b border-destructive/20 bg-destructive/10 px-6 py-2.5 text-sm text-destructive">
            <AlertTriangle className="size-4" />
            {t.billing.expiredBanner}
            <Link href="/settings/billing" className="ml-auto font-semibold underline">{t.billing.choose}</Link>
          </div>
        )}
        {!ctx.readOnly && s.status === "trialing" && s.daysLeft <= 5 && (
          <div className="flex items-center gap-2 border-b bg-primary/5 px-6 py-2 text-sm">
            <Sparkles className="size-4 text-primary" />
            {fmt(t.billing.trialBanner, { days: s.daysLeft })}
            <Link href="/settings/billing" className="ml-auto font-semibold text-primary hover:underline">{t.billing.choose}</Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8 animate-in">{children}</main>
      </div>
    </div>
  );
}
