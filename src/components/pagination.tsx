import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Pagination({ page, pageSize, total, basePath, params }: { page: number; pageSize: number; total: number; basePath: string; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => ({ pathname: basePath, query: Object.fromEntries(Object.entries({ ...params, page: String(p) }).filter(([, v]) => v)) });
  return (
    <div className="flex items-center justify-between gap-2 px-5 py-3 text-sm text-muted-foreground">
      <span className="tabular">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} / {total}</span>
      <div className="flex gap-1">
        <Link aria-disabled={page <= 1} href={href(Math.max(1, page - 1))} className={cn(buttonVariants({ variant: "outline", size: "icon" }), page <= 1 && "pointer-events-none opacity-40")}><ChevronLeft /></Link>
        <Link aria-disabled={page >= pages} href={href(Math.min(pages, page + 1))} className={cn(buttonVariants({ variant: "outline", size: "icon" }), page >= pages && "pointer-events-none opacity-40")}><ChevronRight /></Link>
      </div>
    </div>
  );
}

export const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
export const pageNum = (v: unknown) => Math.max(1, Number(typeof v === "string" ? v : 1) || 1);
