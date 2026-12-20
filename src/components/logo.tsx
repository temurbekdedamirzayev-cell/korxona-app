import { cn } from "@/lib/utils";

export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-[oklch(0.55_0.2_300)] text-primary-foreground shadow-sm">
        <svg viewBox="0 0 24 24" className="size-4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 20V4" />
          <path d="M4 12 13 4" />
          <path d="M8.5 8.2 15 20" />
          <path d="M17 13h3v7" />
        </svg>
      </span>
      {withText && <span className="text-lg">Korxona</span>}
    </span>
  );
}
