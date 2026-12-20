import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber, num } from "@/lib/money";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/print-button";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";

export default async function ProductionCheckPage(props: PageProps<"/inventory/checks/[id]">) {
  const ctx = await requirePagePermission("inventory.manage");
  const [t, locale, { id }] = await Promise.all([getT(), getLocale(), props.params]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withTenant(ctx.companyId, async (tx) => {
    const [check] = await tx
      .select({ c: schema.productionChecks, branch: schema.branches.name })
      .from(schema.productionChecks)
      .innerJoin(schema.branches, eq(schema.branches.id, schema.productionChecks.branchId))
      .where(and(eq(schema.productionChecks.id, id), eq(schema.productionChecks.companyId, ctx.companyId)));
    if (!check) return null;
    const items = await tx
      .select({ i: schema.productionCheckItems, name: schema.products.name, unit: schema.products.unit })
      .from(schema.productionCheckItems)
      .innerJoin(schema.products, eq(schema.products.id, schema.productionCheckItems.productId))
      .where(eq(schema.productionCheckItems.checkId, id))
      .orderBy(asc(schema.products.name));
    const output = await tx
      .select({ name: schema.products.name, unit: schema.products.unit, quantity: schema.productions.quantity, cost: schema.productions.totalCost })
      .from(schema.productions)
      .innerJoin(schema.products, eq(schema.products.id, schema.productions.productId))
      .where(and(eq(schema.productions.companyId, ctx.companyId), eq(schema.productions.branchId, check.c.branchId), eq(schema.productions.date, check.c.date)))
      .orderBy(asc(schema.products.name));
    const defects = await tx
      .select({ d: schema.productionDefects, name: schema.products.name, unit: schema.products.unit, employee: schema.employees.fullName })
      .from(schema.productionDefects)
      .innerJoin(schema.products, eq(schema.products.id, schema.productionDefects.productId))
      .leftJoin(schema.employees, eq(schema.employees.id, schema.productionDefects.employeeId))
      .where(eq(schema.productionDefects.checkId, id))
      .orderBy(asc(schema.products.name));
    const charges = await tx
      .select({ c: schema.employeeCharges, employee: schema.employees.fullName })
      .from(schema.employeeCharges)
      .innerJoin(schema.employees, eq(schema.employees.id, schema.employeeCharges.employeeId))
      .where(and(eq(schema.employeeCharges.companyId, ctx.companyId), eq(schema.employeeCharges.checkId, id)));
    const responsible = check.c.responsibleId
      ? (await tx.select({ name: schema.employees.fullName }).from(schema.employees).where(inArray(schema.employees.id, [check.c.responsibleId])))[0]?.name ?? null
      : null;
    return { check, items, output, defects, charges, responsible };
  });
  if (!data) notFound();
  const { check, items, output, defects, charges, responsible } = data;
  const chargeOf = (cid: string | null) => charges.find((c) => c.c.id === cid);
  const shortageCharges = charges.filter((c) => c.c.reason === "shortage");
  const m = (v: string | number) => formatMoney(v, ctx.baseCurrency, locale);
  const q = (v: string | number) => formatNumber(v, locale);
  const tone = (v: number) => (v < 0 ? "text-destructive" : v > 0 ? "text-success" : "text-muted-foreground");
  return (
    <>
      <PageHeader title={`${t.production.checks} #${check.c.number}`} description={`${check.branch} · ${check.c.date}${check.c.note ? ` · ${check.c.note}` : ""}`}>
        <Button variant="ghost" asChild><Link href="/inventory/checks"><ArrowLeft />{t.common.back}</Link></Button>
        <PrintButton label={t.common.print} />
      </PageHeader>
      {(responsible || shortageCharges.length > 0) && (
        <Card className="mb-4 p-4 text-sm">
          {responsible && <div><span className="font-medium">{t.production.responsible}:</span> {responsible}</div>}
          {shortageCharges.map(({ c, employee }) => (
            <div key={c.id}>
              <span className="font-medium">{t.production.chargeShortage}:</span> {employee} — {m(c.amount)} ·{" "}
              <Link href="/hr/charges" className="text-primary hover:underline">#{c.number}</Link> · {c.consent ? t.charges.consentYes : t.charges.consentNo}
            </div>
          ))}
        </Card>
      )}
      {output.length > 0 && (
        <Card className="mb-4 p-4 text-sm">
          <span className="font-medium">{t.production.output}:</span>{" "}
          {output.map((o) => `${o.name} ${q(o.quantity)} ${o.unit} (${m(o.cost)})`).join(" · ")}
        </Card>
      )}
      <Card className="overflow-hidden">
        <Table>
          <THead>
            <TR>
              <TH>{t.production.material}</TH><TH className="text-right">{t.production.opening}</TH><TH className="text-right">{t.production.received}</TH>
              <TH className="text-right">{t.production.consumed}</TH><TH className="text-right">{t.production.norm}</TH><TH className="text-right">{t.production.otherOut}</TH>
              <TH className="text-right">{t.production.book}</TH><TH className="text-right">{t.production.counted}</TH><TH className="text-right">{t.production.difference}</TH>
              <TH className="text-right">{t.production.variance}</TH>
            </TR>
          </THead>
          <TBody>
            {items.map(({ i, name, unit }) => (
              <TR key={i.id}>
                <TD><div className="font-medium">{name}</div><div className="text-xs text-muted-foreground">{unit}</div></TD>
                <TD className="text-right tabular text-muted-foreground">{q(i.opening)}</TD>
                <TD className="text-right tabular">{q(i.received)}</TD>
                <TD className={cn("text-right tabular", num(i.consumed) - num(i.norm) > 0.0005 && "text-warning")}>{q(i.consumed)}</TD>
                <TD className="text-right tabular text-muted-foreground">{q(i.norm)}</TD>
                <TD className="text-right tabular text-muted-foreground">{q(i.otherOut)}</TD>
                <TD className="text-right tabular">{q(i.book)}</TD>
                <TD className="text-right font-medium tabular">{q(i.counted)}</TD>
                <TD className={cn("text-right tabular font-medium", tone(num(i.difference)))}>{num(i.difference) > 0 ? "+" : ""}{q(i.difference)}</TD>
                <TD className={cn("text-right tabular", tone(num(i.varianceCost)))}>{m(i.varianceCost)}</TD>
              </TR>
            ))}
          </TBody>
          <TFoot>
            <TR>
              <TD colSpan={9}>{t.common.total}</TD>
              <TD className={cn("text-right tabular", tone(num(check.c.varianceCost)))}>{m(check.c.varianceCost)}</TD>
            </TR>
          </TFoot>
        </Table>
      </Card>
      {defects.length > 0 && (
        <Card className="mt-4 overflow-hidden">
          <div className="border-b px-4 py-3 font-medium">{t.production.defects}</div>
          <Table>
            <THead>
              <TR>
                <TH>{t.production.material}</TH><TH className="text-right">{t.common.quantity}</TH><TH className="text-right">{t.production.defectCost}</TH>
                <TH>{t.production.defectEmployee}</TH><TH>{t.production.recover}</TH><TH>{t.common.note}</TH>
              </TR>
            </THead>
            <TBody>
              {defects.map(({ d, name, unit, employee }) => {
                const ch = chargeOf(d.chargeId);
                return (
                  <TR key={d.id}>
                    <TD className="font-medium">{name}</TD>
                    <TD className="text-right tabular">{q(d.quantity)} {unit}</TD>
                    <TD className="text-right tabular text-destructive">{m(d.totalCost)}</TD>
                    <TD>{employee ?? "—"}</TD>
                    <TD>{ch ? <Link href="/hr/charges" className="text-primary hover:underline">#{ch.c.number} · {ch.c.consent ? t.charges.consentYes : t.charges.consentNo}</Link> : t.charges.none}</TD>
                    <TD className="text-xs text-muted-foreground">{d.note ?? ""}</TD>
                  </TR>
                );
              })}
            </TBody>
            <TFoot>
              <TR><TD colSpan={2}>{t.common.total}</TD><TD className="text-right tabular text-destructive">{m(check.c.defectCost)}</TD><TD colSpan={3} /></TR>
            </TFoot>
          </Table>
        </Card>
      )}
    </>
  );
}
