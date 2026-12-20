import { asc } from "drizzle-orm";
import { schema, withSystem } from "@/db";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney } from "@/lib/money";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ActionForm, Fld, SubmitButton } from "@/components/ui/form";
import { updatePlanAction } from "../actions";

export default async function AdminPlans() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const plans = await withSystem((tx) => tx.select().from(schema.plans).orderBy(asc(schema.plans.sortOrder)));
  return (
    <>
      <PageHeader title={t.admin.plans} description={t.billing.limits.unlimited + ": —"} />
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">{p.name} <Badge variant={p.isActive ? "success" : "secondary"}>{p.code}</Badge></CardTitle>
              <div className="text-sm text-muted-foreground">{formatMoney(p.priceMonthly, p.currency, locale)} {t.billing.perMonth}</div>
            </CardHeader>
            <CardContent>
              <ActionForm action={updatePlanAction} className="grid gap-3">
                <input type="hidden" name="planId" value={p.id} />
                <div className="grid grid-cols-2 gap-3">
                  <Fld name="priceMonthly" label={t.billing.monthly}><Input name="priceMonthly" type="number" min={0} defaultValue={Number(p.priceMonthly)} /></Fld>
                  <Fld name="priceYearly" label={t.billing.yearly}><Input name="priceYearly" type="number" min={0} defaultValue={Number(p.priceYearly)} /></Fld>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Fld name="maxUsers" label={t.billing.limits.users}><Input name="maxUsers" type="number" min={0} defaultValue={p.limits.maxUsers ?? ""} /></Fld>
                  <Fld name="maxEmployees" label={t.billing.limits.employees}><Input name="maxEmployees" type="number" min={0} defaultValue={p.limits.maxEmployees ?? ""} /></Fld>
                  <Fld name="maxProducts" label={t.billing.limits.products}><Input name="maxProducts" type="number" min={0} defaultValue={p.limits.maxProducts ?? ""} /></Fld>
                </div>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="ai" defaultChecked={p.limits.ai} className="size-4 accent-[var(--primary)]" />{t.billing.limits.ai}</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="telegram" defaultChecked={p.limits.telegram} className="size-4 accent-[var(--primary)]" />{t.billing.limits.telegram}</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={p.isActive} className="size-4 accent-[var(--primary)]" />{t.admin.activate}</label>
                </div>
                <SubmitButton>{t.common.save}</SubmitButton>
              </ActionForm>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
