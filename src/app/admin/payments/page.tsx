import { desc, eq } from "drizzle-orm";
import { schema, withSystem } from "@/db";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { markPaidAction } from "../actions";

export default async function AdminPayments() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const rows = await withSystem((tx) =>
    tx
      .select({ p: schema.billingPayments, company: schema.companies.name, plan: schema.plans.name })
      .from(schema.billingPayments)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.billingPayments.companyId))
      .innerJoin(schema.plans, eq(schema.plans.id, schema.billingPayments.planId))
      .orderBy(desc(schema.billingPayments.createdAt))
      .limit(300),
  );
  return (
    <>
      <PageHeader title={t.billing.payments} />
      <Card className="overflow-hidden">
        <Table>
          <THead><TR><TH>{t.common.date}</TH><TH>{t.admin.companies}</TH><TH>{t.admin.plans}</TH><TH>{t.common.period}</TH><TH>Provider</TH><TH className="text-right">{t.common.amount}</TH><TH>{t.common.status}</TH><TH /></TR></THead>
          <TBody>
            {rows.map(({ p, company, plan }) => (
              <TR key={p.id}>
                <TD className="whitespace-nowrap tabular text-xs text-muted-foreground">{p.createdAt.toLocaleString("ru-RU")}</TD>
                <TD className="font-medium">{company}</TD>
                <TD>{plan}</TD>
                <TD>{p.billingCycle === "monthly" ? t.billing.monthly : t.billing.yearly}</TD>
                <TD className="font-mono text-xs">{p.provider}{p.providerRef ? ` · ${p.providerRef}` : ""}</TD>
                <TD className="text-right tabular">{formatMoney(p.amount, p.currency, locale)}</TD>
                <TD><Badge variant={p.status === "paid" ? "success" : p.status === "pending" ? "warning" : "destructive"}>{p.status}</Badge></TD>
                <TD className="text-right">{p.status === "pending" && <ActionButton action={markPaidAction} fields={{ paymentId: p.id }} size="sm" variant="default" confirm={`${t.admin.markPaid}?`}>{t.admin.markPaid}</ActionButton>}</TD>
              </TR>
            ))}
            {rows.length === 0 && <TR><TD colSpan={8} className="py-8 text-center text-muted-foreground">{t.common.noData}</TD></TR>}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
