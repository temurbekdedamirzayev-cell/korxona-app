import { asc, eq } from "drizzle-orm";
import { Wallet, Landmark, CreditCard, Archive } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { accountBalances } from "@/lib/services/accounting";
import { getRate } from "@/lib/services/rates";
import { listBranches } from "@/lib/services/branches";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { AccountDialog } from "../forms";
import { updateAccountAction } from "../actions";

const ICON = { cash: Wallet, bank: Landmark, card: CreditCard } as const;

export default async function AccountsPage() {
  const ctx = await requirePagePermission("finance.view");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const today = todayISO(ctx.company.timezone);
  const { rows, branches } = await withTenant(ctx.companyId, async (tx) => {
    const accs = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, ctx.companyId)).orderBy(asc(schema.accounts.isArchived), asc(schema.accounts.createdAt));
    const bal = await accountBalances(tx, ctx.companyId);
    const out = [];
    for (const a of accs) {
      const rate = await getRate(tx, ctx.companyId, ctx.baseCurrency, a.currency, today).catch(() => null);
      out.push({ ...a, balance: bal.get(a.id) ?? 0, rate });
    }
    return { rows: out, branches: (await listBranches(tx, ctx.companyId, { includeArchived: true })).map((b) => ({ id: b.id, name: b.name, isArchived: b.isArchived })) };
  });
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const total = rows.filter((r) => !r.isArchived).reduce((s, r) => s + (r.rate ? r.balance * r.rate : 0), 0);
  const manage = ctx.permissions.has("finance.manage") && !ctx.readOnly;

  return (
    <>
      <PageHeader title={t.nav.accounts} description={`${t.common.total}: ${formatMoney(total, ctx.baseCurrency, locale)}`}>
        {manage && <AccountDialog baseCurrency={ctx.baseCurrency} branches={branches.filter((b) => !b.isArchived)} />}
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((a) => {
          const Icon = ICON[a.type];
          return (
            <Card key={a.id} className={`relative overflow-hidden p-5 ${a.isArchived ? "opacity-60" : ""}`}>
              <div className="absolute -right-6 -top-6 size-24 rounded-full bg-primary/5" />
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span>
                  <div>
                    <div className="font-semibold">{a.name}</div>
                    <div className="text-xs text-muted-foreground">{t.finance.accountTypes[a.type]} · {a.currency}{a.branchId && branchName.get(a.branchId) ? ` · ${branchName.get(a.branchId)}` : ""}</div>
                  </div>
                </div>
                {a.isArchived && <Badge variant="secondary">{t.common.archived}</Badge>}
              </div>
              <div className={`mt-5 text-2xl font-semibold tabular ${a.balance < 0 ? "text-destructive" : ""}`}>{formatMoney(a.balance, a.currency, locale)}</div>
              {a.currency !== ctx.baseCurrency && (
                <div className="text-xs text-muted-foreground tabular">
                  ≈ {a.rate ? formatMoney(a.balance * a.rate, ctx.baseCurrency, locale) : t.finance.rateMissing}
                </div>
              )}
              {manage && (
                <div className="mt-4 flex justify-end">
                  <ActionButton action={updateAccountAction} fields={{ id: a.id, name: a.name, archived: String(!a.isArchived), branchId: a.branchId ?? "" }} size="sm">
                    <Archive />{a.isArchived ? t.common.open : t.common.archive}
                  </ActionButton>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}
