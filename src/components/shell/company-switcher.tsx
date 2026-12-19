"use client";
import { useTransition } from "react";
import { Check, ChevronsUpDown, Plus, Building2 } from "lucide-react";
import Link from "next/link";
import { switchCompanyAction } from "@/app/actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { useT } from "@/lib/i18n/client";

export function CompanySwitcher({ current, companies }: { current: { id: string; name: string; role: string }; companies: { companyId: string; name: string; role: string }[] }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-accent disabled:opacity-60" disabled={pending}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Building2 className="size-4" /></span>
        <span className="min-w-0">
          <span className="block max-w-[11rem] truncate text-sm font-semibold sm:max-w-[16rem]">{current.name}</span>
          <span className="block text-xs text-muted-foreground">{t.roles[current.role as keyof typeof t.roles]}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t.nav.switchCompany}</DropdownMenuLabel>
        {companies.map((c) => (
          <DropdownMenuItem key={c.companyId} onSelect={() => c.companyId !== current.id && start(() => switchCompanyAction(c.companyId))}>
            <span className="flex-1 truncate">{c.name}</span>
            {c.companyId === current.id && <Check className="text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/onboarding"><Plus />{t.nav.newCompany}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
