import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function Kpi({
  label,
  value,
  icon,
  change,
  changeLabel,
  tone = "default",
  invert = false,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  change?: number | null;
  changeLabel?: string;
  tone?: "default" | "success" | "danger" | "warning";
  invert?: boolean;
}) {
  const good = change == null ? null : invert ? change <= 0 : change >= 0;
  return (
    <Card className="group relative overflow-hidden p-4 transition hover:shadow-md sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-xl font-semibold tracking-tight tabular xl:text-[1.35rem] break-words" title={value}>{value}</p>
        </div>
        <div
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-5",
            tone === "default" && "bg-primary/10 text-primary",
            tone === "success" && "bg-success/12 text-success",
            tone === "danger" && "bg-destructive/10 text-destructive",
            tone === "warning" && "bg-warning/15 text-warning",
          )}
        >
          {icon}
        </div>
      </div>
      {change != null && (
        <div className="mt-3 flex items-center gap-1 text-xs">
          <span className={cn("inline-flex items-center gap-0.5 font-semibold", good ? "text-success" : "text-destructive")}>
            {change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(change).toFixed(1)}%
          </span>
          <span className="text-muted-foreground">{changeLabel}</span>
        </div>
      )}
    </Card>
  );
}
