"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import * as D from "@radix-ui/react-dialog";
import {
  LayoutDashboard, ArrowLeftRight, Wallet, Tags, Coins, Users, Package, History, ShoppingCart, Truck, Factory,
  UserRound, Banknote, HandCoins, FileBarChart, Sparkles, Building2, ShieldCheck, CreditCard, Send, ScrollText, Crown, Menu, Store, Repeat, ClipboardCheck, Scale,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";
import type { NavGroup, NavIcon } from "./nav";

const ICONS: Record<NavIcon, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard, transactions: ArrowLeftRight, accounts: Wallet, categories: Tags, currencies: Coins,
  counterparties: Users, products: Package, movements: History, sales: ShoppingCart, purchases: Truck, production: Factory,
  employees: UserRound, payroll: Banknote, advances: HandCoins, reports: FileBarChart, ai: Sparkles, company: Building2,
  members: ShieldCheck, billing: CreditCard, telegram: Send, audit: ScrollText, admin: Crown, branches: Store, transfers: Repeat, checks: ClipboardCheck, charges: Scale,
};

function NavList({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-5 px-3 pb-6">
      {groups.map((g, i) => (
        <div key={i} className="grid gap-0.5">
          {g.label && <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{g.label}</div>}
          {g.items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                  active && "bg-primary/10 text-primary hover:bg-primary/12 hover:text-primary",
                )}
              >
                <Icon className={cn("size-4.5 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ groups, footer }: { groups: NavGroup[]; footer?: React.ReactNode }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r bg-sidebar lg:flex">
      <div className="flex h-16 items-center px-6">
        <Link href="/dashboard"><Logo /></Link>
      </div>
      <div className="flex-1 overflow-y-auto pt-2">
        <NavList groups={groups} />
      </div>
      {footer && <div className="border-t p-3">{footer}</div>}
    </aside>
  );
}

export function MobileNav({ groups }: { groups: NavGroup[] }) {
  const [open, setOpen] = useState(false);
  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Trigger className="grid size-9 place-items-center rounded-lg hover:bg-accent lg:hidden" aria-label="Menu">
        <Menu className="size-5" />
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in" />
        <D.Content className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-y-auto border-r bg-sidebar shadow-xl data-[state=open]:animate-in">
          <D.Title className="flex h-16 items-center px-6"><Logo /></D.Title>
          <D.Description className="sr-only">Navigation</D.Description>
          <NavList groups={groups} onNavigate={() => setOpen(false)} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
