import Link from "next/link";
import { cn } from "@/lib/utils";
import { addDaysISO, startOfMonthISO, todayISO } from "@/lib/utils";

export type PeriodKey = "today" | "week" | "month" | "year";

export function resolvePeriod(p: unknown, tz: string, from?: unknown, to?: unknown) {
  const today = todayISO(tz);
  const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  if (iso(from) && iso(to)) return { key: "custom" as const, from: iso(from)!, to: iso(to)! };
  const key: PeriodKey = p === "today" || p === "week" || p === "year" ? p : "month";
  const from_ =
    key === "today" ? today : key === "week" ? addDaysISO(today, -6) : key === "year" ? today.slice(0, 4) + "-01-01" : startOfMonthISO(today);
  return { key, from: from_, to: today };
}

export function PeriodTabs({ current, labels, basePath, extra = {} }: { current: string; labels: Record<PeriodKey, string>; basePath: string; extra?: Record<string, string> }) {
  return (
    <div className="inline-flex rounded-lg border bg-card p-1 shadow-xs">
      {(Object.keys(labels) as PeriodKey[]).map((k) => (
        <Link
          key={k}
          href={{ pathname: basePath, query: { ...extra, p: k } }}
          className={cn(
            "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition",
            current === k ? "bg-primary text-primary-foreground shadow-sm" : "hover:text-foreground",
          )}
        >
          {labels[k]}
        </Link>
      ))}
    </div>
  );
}
