import { Users } from "lucide-react";
import { withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { counterpartyBalances } from "@/lib/services/accounting";
import { receivablesAging } from "@/lib/services/reports";
import { schema } from "@/db";
import { eq } from "drizzle-orm";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { financeOptions } from "../options";
import { CounterpartyDialog, CounterpartyEditDialog, SettleDialog } from "../forms";

export default async function CounterpartiesPage() {
  const ctx = await requirePagePermission("finance.view");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const today = todayISO(ctx.company.timezone);
  const { rows, opts, info, aging } = await withTenant(ctx.companyId, async (tx) => ({
    rows: await counterpartyBalances(tx, ctx.companyId),
    opts: await financeOptions(tx, ctx.companyId),
    info: await tx.select().from(schema.counterparties).where(eq(schema.counterparties.companyId, ctx.companyId)),
    aging: await receivablesAging(tx, ctx.companyId, today),
  }));
  const byId = new Map(info.map((c) => [c.id, c]));
  const overdue = new Map(aging.map((a) => [a.id, a.overdue]));
  const manage = ctx.permissions.has("finance.manage") && !ctx.readOnly;
  const m = (v: number) => formatMoney(v, ctx.baseCurrency, locale);
  const sum = (k: "receivable" | "payable") => rows.reduce((s, r) => s + Math.max(0, r[k]), 0);
  return (
    <>
      <PageHeader title={t.nav.counterparties}>{manage && <CounterpartyDialog />}</PageHeader>
      <Card className="overflow-hidden">
        {rows.length === 0 ? <EmptyState title={t.common.noData} icon={<Users />} /> : (
          <Table>
            <THead>
              <TR><TH>{t.common.name}</TH><TH>{t.common.type}</TH><TH className="text-right">{t.finance.receivable}</TH><TH className="text-right">{t.finance.overdue}</TH><TH className="text-right">{t.finance.creditLimit}</TH><TH className="text-right">{t.finance.payable}</TH>{manage && <TH />}</TR>
            </THead>
            <TBody>
              {rows.map((r) => {
                const c = byId.get(r.id);
                const od = overdue.get(r.id) ?? 0;
                return (
                <TR key={r.id}>
                  <TD className="font-medium">
                    {r.name}
                    {c?.paymentTermDays != null && <div className="text-xs font-normal text-muted-foreground">{t.finance.paymentTermDays}: {c.paymentTermDays}</div>}
                  </TD>
                  <TD><Badge variant="secondary">{t.finance.counterpartyTypes[r.type as "customer"]}</Badge></TD>
                  <TD className={`text-right tabular ${r.receivable > 0 ? "font-semibold text-warning" : "text-muted-foreground"}`}>{m(r.receivable)}</TD>
                  <TD className={`text-right tabular ${od > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{od > 0 ? m(od) : "—"}</TD>
                  <TD className="text-right tabular text-muted-foreground">{c?.creditLimit != null ? m(Number(c.creditLimit)) : "—"}</TD>
                  <TD className={`text-right tabular ${r.payable > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{m(r.payable)}</TD>
                  {manage && (
                    <TD className="text-right">
                      <div className="flex justify-end gap-1">
                        {c && <CounterpartyEditDialog cp={{ id: c.id, name: c.name, phone: c.phone, tin: c.tin, creditLimit: c.creditLimit, paymentTermDays: c.paymentTermDays }} />}
                        {r.type !== "supplier" && <SettleDialog counterparty={r} type="income" accounts={opts.accounts} today={today} suggested={Math.max(0, r.receivable)} />}
                        {r.type !== "customer" && <SettleDialog counterparty={r} type="expense" accounts={opts.accounts} today={today} suggested={Math.max(0, r.payable)} />}
                      </div>
                    </TD>
                  )}
                </TR>
                );
              })}
            </TBody>
            <TFoot>
              <TR><TD colSpan={2}>{t.common.total}</TD><TD className="text-right tabular">{m(sum("receivable"))}</TD><TD className="text-right tabular">{m(aging.reduce((a, x) => a + x.overdue, 0))}</TD><TD /><TD className="text-right tabular">{m(sum("payable"))}</TD>{manage && <TD />}</TR>
            </TFoot>
          </Table>
        )}
      </Card>
    </>
  );
}
