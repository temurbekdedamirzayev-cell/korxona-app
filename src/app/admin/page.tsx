import { asc, count, desc, eq, sql } from "drizzle-orm";
import { Building2, CreditCard, Sparkles, Users } from "lucide-react";
import { schema, withSystem } from "@/db";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { subscriptionState } from "@/lib/services/billing-state";
import { Kpi } from "@/components/kpi";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { ActionButton, Fld, FormDialog } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { changePlanAction, extendSubscriptionAction, setCompanyActiveAction } from "./actions";

export default async function AdminHome(props: PageProps<"/admin">) {
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const data = await withSystem(async (tx) => {
    const plans = await tx.select().from(schema.plans).orderBy(asc(schema.plans.sortOrder));
    const rows = await tx
      .select({
        c: schema.companies,
        sub: schema.subscriptions,
        members: sql<number>`(select count(*)::int from memberships m where m.company_id = "companies"."id")`,
        owner: sql<string | null>`(select u.email from memberships m join users u on u.id = m.user_id where m.company_id = "companies"."id" and m.role = 'owner' limit 1)`,
      })
      .from(schema.companies)
      .leftJoin(schema.subscriptions, eq(schema.subscriptions.companyId, schema.companies.id))
      .where(q ? sql`${schema.companies.name} ilike ${"%" + q + "%"}` : undefined)
      .orderBy(desc(schema.companies.createdAt))
      .limit(200);
    const [u] = await tx.select({ n: count() }).from(schema.users);
    const [rev] = await tx
      .select({ s: sql<string>`coalesce(sum(amount),0)` })
      .from(schema.billingPayments)
      .where(sql`${schema.billingPayments.status} = 'paid' and ${schema.billingPayments.paidAt} > now() - interval '30 days'`);
    return { plans, rows, users: u?.n ?? 0, revenue30: Number(rev?.s ?? 0) };
  });
  const planById = new Map(data.plans.map((p) => [p.id, p]));
  let mrr = 0, active = 0, trials = 0;
  for (const r of data.rows) {
    const st = subscriptionState(r.sub);
    const p = r.sub ? planById.get(r.sub.planId) : null;
    if (st.status === "active" || st.status === "past_due") {
      active++;
      if (p) mrr += r.sub!.billingCycle === "yearly" ? Number(p.priceYearly) / 12 : Number(p.priceMonthly);
    }
    if (st.status === "trialing") trials++;
  }
  const fmtDate = (d: Date | null | undefined) => (d ? d.toLocaleDateString("ru-RU") : "—");
  return (
    <>
      <PageHeader title={t.admin.title} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t.admin.mrr} value={formatMoney(mrr, "UZS", locale)} icon={<CreditCard className="size-4" />} tone="success" />
        <Kpi label={t.admin.activeSubs} value={String(active)} icon={<Sparkles className="size-4" />} />
        <Kpi label={t.admin.trials} value={String(trials)} icon={<Building2 className="size-4" />} tone="warning" />
        <Kpi label={t.admin.users} value={String(data.users)} icon={<Users className="size-4" />} />
      </div>
      <form className="mb-3 flex gap-2">
        <Input name="q" defaultValue={q} placeholder={t.common.search} className="max-w-xs" />
        <Button type="submit" variant="outline">{t.common.search}</Button>
      </form>
      <Card className="overflow-hidden">
        <Table>
          <THead><TR><TH>{t.admin.companies}</TH><TH>Owner</TH><TH>{t.admin.users}</TH><TH>{t.admin.plans}</TH><TH>{t.common.status}</TH><TH>{t.billing.expires}</TH><TH className="text-right">{t.common.actions}</TH></TR></THead>
          <TBody>
            {data.rows.map(({ c, sub, members, owner }) => {
              const st = subscriptionState(sub);
              return (
                <TR key={c.id} className={c.isActive ? "" : "opacity-60"}>
                  <TD><div className="font-medium">{c.name}</div><div className="text-xs text-muted-foreground">{fmtDate(c.createdAt)} · {c.baseCurrency}</div></TD>
                  <TD className="text-xs">{owner ?? "—"}</TD>
                  <TD className="tabular">{members}</TD>
                  <TD>{sub ? planById.get(sub.planId)?.name : "—"}</TD>
                  <TD>
                    <Badge variant={st.status === "active" ? "success" : st.status === "trialing" ? "default" : st.status === "past_due" ? "warning" : "destructive"}>{t.billing.statuses[st.status]}</Badge>
                    {!c.isActive && <Badge variant="destructive" className="ml-1">off</Badge>}
                  </TD>
                  <TD className="whitespace-nowrap tabular text-xs">{fmtDate(st.endsAt)}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <FormDialog trigger={<Button size="sm" variant="outline">{t.admin.extend}</Button>} title={`${t.admin.extend}: ${c.name}`} action={extendSubscriptionAction}>
                        <input type="hidden" name="companyId" value={c.id} />
                        <Fld name="days" label={t.admin.days}><Input name="days" type="number" min={1} defaultValue={30} required /></Fld>
                      </FormDialog>
                      <FormDialog trigger={<Button size="sm" variant="outline">{t.admin.changePlan}</Button>} title={`${t.admin.changePlan}: ${c.name}`} action={changePlanAction}>
                        <input type="hidden" name="companyId" value={c.id} />
                        <Fld name="planId" label={t.admin.plans}>
                          <NativeSelect name="planId" defaultValue={sub?.planId}>
                            {data.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </NativeSelect>
                        </Fld>
                      </FormDialog>
                      <ActionButton action={setCompanyActiveAction} fields={{ companyId: c.id, active: String(!c.isActive) }} size="sm" variant={c.isActive ? "ghost" : "default"} confirm={c.isActive ? t.admin.deactivate + "?" : undefined}>
                        {c.isActive ? t.admin.deactivate : t.admin.activate}
                      </ActionButton>
                    </div>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">{t.billing.payments} (30d): {formatMoney(data.revenue30, "UZS", locale)}</p>
    </>
  );
}
