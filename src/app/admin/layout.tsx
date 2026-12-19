import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireSuperAdmin } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireSuperAdmin();
  const t = await getT();
  const tabs = [
    { href: "/admin", label: t.admin.companies },
    { href: "/admin/payments", label: t.billing.payments },
    { href: "/admin/users", label: t.admin.users },
    { href: "/admin/plans", label: t.admin.plans },
  ];
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Logo />
          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Super admin</span>
          <nav className="ml-4 hidden gap-1 md:flex">
            {tabs.map((tab) => (
              <Link key={tab.href} href={tab.href} className="rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">{tab.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <LocaleSwitcher compact />
            <ThemeToggle />
            <Link href="/dashboard" className="ml-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t.nav.dashboard}</Link>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
          {tabs.map((tab) => (
            <Link key={tab.href} href={tab.href} className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent">{tab.label}</Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
    </div>
  );
}
