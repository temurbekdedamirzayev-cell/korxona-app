"use client";
import { Bell } from "lucide-react";
import { useTransition } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { useT } from "@/lib/i18n/client";
import { markNotificationsRead } from "@/app/(app)/shared-actions";

export function Notifications({ items }: { items: { id: string; title: string; body: string | null; createdAt: string; isRead: boolean }[] }) {
  const { t } = useT();
  const [, start] = useTransition();
  const unread = items.filter((i) => !i.isRead).length;
  return (
    <DropdownMenu onOpenChange={(o) => !o && unread > 0 && start(() => markNotificationsRead())}>
      <DropdownMenuTrigger className="relative grid size-9 place-items-center rounded-lg hover:bg-accent" aria-label={t.nav.notifications}>
        <Bell className="size-4.5" />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>{t.nav.notifications}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 && <div className="px-2 py-6 text-center text-sm text-muted-foreground">{t.common.noData}</div>}
        {items.map((n) => (
          <DropdownMenuItem key={n.id} className="flex-col items-start gap-0.5">
            <span className="flex w-full items-center gap-2 text-sm font-medium">
              {!n.isRead && <span className="size-1.5 rounded-full bg-primary" />}
              ⚠️ {t.inventory.lowStockAlert}: {n.title}
            </span>
            <span className="text-xs text-muted-foreground">{n.body} · {new Date(n.createdAt).toLocaleString()}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
