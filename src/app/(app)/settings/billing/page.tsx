import { asc, desc, eq } from "drizzle-orm";
import { Check, X } from "lucide-react";
import { schema, withTenant, withSystem } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PlanButton } from "../forms";

export default async function BillingPage() {
  const ctx = await requirePagePermission("billing.manage");
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const plans = await withSystem((tx) => tx.select().from(schema.plans).where(eq(schema.plans.isActive, true)).orderBy(asc(schema.plans.sortOrder)));
  const payments = await withTenant(ctx.companyId, (tx) =>
    tx
      .select({ p: schema.billingPayments, plan: schema.plans.name })
      .from(schema.billingPayments)
      .innerJoin(schema.plans, eq(schema.plans.id, schema.billingPayments.planId))
      .where(eq(schema.billingPayments.companyId, ctx.companyId))
      .orderBy(desc(schema.billingPayments.createdAt))
      .limit(24),
  );
  const s = ctx.subState;
  const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString(locale === "en" ? "en-US" : locale === "ru" ? "ru-RU" : "uz-UZ") : "—");
  const lim = (v: number | null) => (v == null ? t.billing.limits.unlimited : String(v));
  return (
    <>
      <PageHeader title={t.billing.title} />
      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
          <div>
            <div className="text-sm text-muted-foreground">{t.billing.currentPlan}</div>
            <div className="flex items-center gap-2 text-2xl font-semibold">{ctx.plan?.name ?? "—"}
              <Badge variant={s.status === "active" ? "success" : s.status === "trialing" ? "default" : "destructive"}>{t.billing.statuses[s.status]}</Badge>
            </div>
          </div>
          <div className="text-right text-sm">
            <div className="text-muted-foreground">{s.status === "trialing" ? t.billing.trialEnds : s.readOnly ? t.billing.expires : t.billing.renews}</div>
            <div className="font-semibold">{fmtDate(s.endsAt)} {s.daysLeft > 0 && <span className="text-muted-foreground">({s.daysLeft} {t.admin.days})</span>}</div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const current = ctx.plan?.id === p.id;
          const featured = p.code === "business";
          return (
            <Card key={p.id} className={cn("relative flex flex-col", featured && "border-primary shadow-lg shadow-primary/10")}>
              {featured && <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground">★</div>}
              <CardHeader>
                <CardTitle className="flex items-center justify-between">{p.name}{current && <Badge variant="success">{t.billing.current}</Badge>}</CardTitle>
                <div className="pt-2"><span className="text-3xl font-semibold tabular">{formatMoney(p.priceMonthly, p.currency, locale)}</span> <span className="text-sm text-muted-foreground">{t.billing.perMonth}</span></div>
                <div className="text-sm text-muted-foreground">{formatMoney(p.priceYearly, p.currency, locale)} {t.billing.perYear}</div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-4">
                <ul className="grid gap-2 text-sm">
                  <li className="flex justify-between"><span className="text-muted-foreground">{t.billing.limits.users}</span><b>{lim(p.limits.maxUsers)}</b></li>
                  <li className="flex justify-between"><span className="text-muted-foreground">{t.billing.limits.employees}</span><b>{lim(p.limits.maxEmployees)}</b></li>
                  <li className="flex justify-between"><span className="text-muted-foreground">{t.billing.limits.products}</span><b>{lim(p.limits.maxProducts)}</b></li>
                  <li className="flex justify-between"><span className="text-muted-foreground">{t.billing.limits.ai}</span>{p.limits.ai ? <Check className="size-4 text-success" /> : <X className="size-4 text-muted-foreground" />}</li>
                  <li className="flex justify-between"><span className="text-muted-foreground">{t.billing.limits.telegram}</span>{p.limits.telegram ? <Check className="size-4 text-success" /> : <X className="size-4 text-muted-foreground" />}</li>
                </ul>
                <div className="mt-auto grid gap-2">
                  <PlanButton planId={p.id} cycle="monthly" label={`${t.billing.choose} · ${t.billing.monthly}`} variant={featured ? "default" : "outline"} />
                  <PlanButton planId={p.id} cycle="yearly" label={`${t.billing.yearly} (−17%)`} variant="outline" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="mt-6">
        <CardHeader><CardTitle>{t.billing.payments}</CardTitle></CardHeader>
        <CardContent className="px-0">
          <Table>
            <THead><TR><TH>{t.common.date}</TH><TH>{t.admin.plans}</TH><TH>{t.common.period}</TH><TH className="text-right">{t.common.amount}</TH><TH>{t.common.status}</TH></TR></THead>
            <TBody>
              {payments.map(({ p, plan }) => (
                <TR key={p.id}>
                  <TD className="tabular text-muted-foreground">{fmtDate(p.createdAt)}</TD>
                  <TD>{plan}</TD>
                  <TD>{p.billingCycle === "monthly" ? t.billing.monthly : t.billing.yearly}</TD>
                  <TD className="text-right tabular">{formatMoney(p.amount, p.currency, locale)}</TD>
                  <TD><Badge variant={p.status === "paid" ? "success" : p.status === "pending" ? "warning" : "destructive"}>{p.status}</Badge></TD>
                </TR>
              ))}
              {payments.length === 0 && <TR><TD colSpan={5} className="py-8 text-center text-muted-foreground">{t.common.noData}</TD></TR>}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
