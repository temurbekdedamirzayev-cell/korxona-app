import { Factory, Store, Warehouse } from "lucide-react";
import { withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { branchSummary, listBranches } from "@/lib/services/branches";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BranchDialog } from "./forms";

const ICON = { production: Factory, trade: Store, warehouse: Warehouse } as const;

export default async function BranchesPage() {
  const ctx = await requirePagePermission("settings.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const { rows, summary } = await withTenant(ctx.companyId, async (tx) => ({
    rows: await listBranches(tx, ctx.companyId, { includeArchived: true }),
    summary: await branchSummary(tx, ctx.companyId),
  }));
  const manage = !ctx.readOnly;
  return (
    <>
      <PageHeader title={t.branches.title} description={t.branches.subtitle}>{manage && <BranchDialog />}</PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((b) => {
          const Icon = ICON[b.kind];
          const s = summary.get(b.id);
          return (
            <Card key={b.id} className={`p-5 ${b.isArchived ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span>
                  <div>
                    <div className="font-semibold">{b.name}</div>
                    <div className="text-xs text-muted-foreground">{t.branches.kinds[b.kind]}{b.address ? ` · ${b.address}` : ""}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {b.isArchived && <Badge variant="secondary">{t.common.archived}</Badge>}
                  {manage && <BranchDialog branch={b} />}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div><div className="text-xs text-muted-foreground">{t.branches.items}</div><div className="font-semibold tabular">{s?.items ?? 0}</div></div>
                <div><div className="text-xs text-muted-foreground">{t.branches.stockValue}</div><div className="font-semibold tabular">{formatMoney(s?.value ?? 0, ctx.baseCurrency, locale)}</div></div>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
