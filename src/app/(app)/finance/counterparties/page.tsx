import { Users } from "lucide-react";
import { withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { counterpartyBalances } from "@/lib/services/accounting";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { financeOptions } from "../options";
import { CounterpartyDialog, SettleDialog } from "../forms";

export default async function CounterpartiesPage() {
  const ctx = await requirePagePermission("finance.view");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const { rows, opts } = await withTenant(ctx.companyId, async (tx) => ({
    rows: await counterpartyBalances(tx, ctx.companyId),
    opts: await financeOptions(tx, ctx.companyId),
  }));
  const manage = ctx.permissions.has("finance.manage") && !ctx.readOnly;
  const today = todayISO(ctx.company.timezone);
  const m = (v: number) => formatMoney(v, ctx.baseCurrency, locale);
  const sum = (k: "receivable" | "payable") => rows.reduce((s, r) => s + Math.max(0, r[k]), 0);
  return (
    <>
      <PageHeader title={t.nav.counterparties}>{manage && <CounterpartyDialog />}</PageHeader>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Users />} /> : (
          <Table>
            <THead>
              <TR><TH>{t.common.name}</TH><TH>{t.common.type}</TH><TH className="text-right">{t.finance.receivable}</TH><TH className="text-right">{t.finance.payable}</TH>{manage && <TH />}</TR>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD className="font-medium">{r.name}</TD>
                  <TD><Badge variant="secondary">{t.finance.counterpartyTypes[r.type as "customer"]}</Badge></TD>
                  <TD className={`text-right tabular ${r.receivable > 0 ? "font-semibold text-warning" : "text-muted-foreground"}`}>{m(r.receivable)}</TD>
                  <TD className={`text-right tabular ${r.payable > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{m(r.payable)}</TD>
                  {manage && (
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        {r.type !== "supplier" && <SettleDialog counterparty={r} type="income" accounts={opts.accounts} today={today} suggested={Math.max(0, r.receivable)} />}
                        {r.type !== "customer" && <SettleDialog counterparty={r} type="expense" accounts={opts.accounts} today={today} suggested={Math.max(0, r.payable)} />}
                      </div>
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
            <TFoot>
              <TR><TD colSpan={2}>{t.common.total}</TD><TD className="text-right tabular">{m(sum("receivable"))}</TD><TD className="text-right tabular">{m(sum("payable"))}</TD>{manage && <TD />}</TR>
            </TFoot>
          </Table>
        )}
      </Card>
    </>
  );
}
