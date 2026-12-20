"use client";
import Link from "next/link";
import { LogOut, UserRound, Crown } from "lucide-react";
import { logoutAction } from "@/app/actions";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { useT } from "@/lib/i18n/client";
import { initials } from "@/lib/utils";

export function UserMenu({ name, email, isSuperAdmin }: { name: string; email: string; isSuperAdmin: boolean }) {
  const { t } = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-primary/80 to-primary text-xs font-semibold text-primary-foreground ring-offset-2 ring-offset-background transition hover:ring-2 hover:ring-primary/30">
        {initials(name)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-foreground">
          <div className="truncate text-sm font-semibold">{name}</div>
          <div className="truncate text-xs font-normal text-muted-foreground">{email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/settings/profile"><UserRound />{t.settings.profile}</Link></DropdownMenuItem>
        {isSuperAdmin && <DropdownMenuItem asChild><Link href="/admin"><Crown />{t.nav.admin}</Link></DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logoutAction()} className="text-destructive focus:text-destructive"><LogOut />{t.auth.logout}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
