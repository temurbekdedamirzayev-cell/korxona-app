import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { schema, withTenant } from "@/db";
import type { CompanyContext } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, formatNumber, num } from "@/lib/money";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { PrintButton } from "@/components/print-button";

export async function DocDetail({ ctx, id, kind }: { ctx: CompanyContext; id: string; kind: "sale" | "purchase" }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withTenant(ctx.companyId, async (tx) => {
    const D = kind === "sale" ? schema.sales : schema.purchases;
    const [doc] = await tx
      .select({ d: D, cp: schema.counterparties, branch: schema.branches.name })
      .from(D)
      .leftJoin(schema.counterparties, eq(schema.counterparties.id, D.counterpartyId))
      .leftJoin(schema.branches, eq(schema.branches.id, D.branchId))
      .where(and(eq(D.id, id), eq(D.companyId, ctx.companyId)));
    if (!doc) return null;
    const items =
      kind === "sale"
        ? await tx.select({ i: schema.saleItems, p: schema.products }).from(schema.saleItems).innerJoin(schema.products, eq(schema.products.id, schema.saleItems.productId)).where(eq(schema.saleItems.saleId, id))
        : await tx.select({ i: schema.purchaseItems, p: schema.products }).from(schema.purchaseItems).innerJoin(schema.products, eq(schema.products.id, schema.purchaseItems.productId)).where(eq(schema.purchaseItems.purchaseId, id));
    const payments = await tx
      .select({ t: schema.transactions, account: schema.accounts.name })
      .from(schema.transactions)
      .innerJoin(schema.accounts, eq(schema.accounts.id, schema.transactions.accountId))
      .where(and(eq(schema.transactions.refType, kind), eq(schema.transactions.refId, id)));
    return { doc, items, payments };
  });
  if (!data) notFound();
  const { d, cp, branch } = data.doc;
  const paid = data.payments.reduce((s, p) => s + num(p.t.amountBase), 0);
  const debt = num(d.totalBase) - paid;
  const m = (v: number | string, c = d.currency) => formatMoney(v, c, locale);
  const back = kind === "sale" ? "/inventory/sales" : "/inventory/purchases";

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link href={back} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t.common.back}</Link>
        <PrintButton label={t.common.print} />
      </div>
      <Card>
        <CardContent className="space-y-6 p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-sm text-muted-foreground">{kind === "sale" ? t.nav.sales : t.nav.purchases}</div>
              <h1 className="text-3xl font-semibold tracking-tight">#{d.number}</h1>
              <div className="text-sm text-muted-foreground">{d.date}</div>
            </div>
            <div className="text-right text-sm">
              <div className="font-semibold">{ctx.company.name}</div>
              {ctx.company.tin && <div className="text-muted-foreground">{t.common.tin}: {ctx.company.tin}</div>}
              {ctx.company.address && <div className="text-muted-foreground">{ctx.company.address}</div>}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/50 p-4 text-sm">
            <div>
              <div className="text-muted-foreground">{kind === "sale" ? t.inventory.customer : t.inventory.supplier}</div>
              <div className="font-medium">{cp?.name ?? "—"}</div>
              {cp?.phone && <div className="text-muted-foreground">{cp.phone}</div>}
              {cp?.tin && <div className="text-muted-foreground">{t.common.tin}: {cp.tin}</div>}
            </div>
            <div className="text-right">
              <div className="text-muted-foreground">{t.inventory.branch}</div>
              <div className="font-medium">{branch ?? "—"}</div>
            </div>
          </div>
          <Table>
            <THead><TR><TH>#</TH><TH>{t.inventory.product}</TH><TH className="text-right">{t.common.quantity}</TH><TH className="text-right">{t.common.price}</TH><TH className="text-right">{t.common.total}</TH></TR></THead>
            <TBody>
              {data.items.map(({ i, p }, idx) => (
                <TR key={i.id}>
                  <TD className="text-muted-foreground">{idx + 1}</TD>
                  <TD className="font-medium">{p.name}</TD>
                  <TD className="text-right tabular">{formatNumber(i.quantity, locale)} {p.unit}</TD>
                  <TD className="text-right tabular">{m(i.price)}</TD>
                  <TD className="text-right tabular">{m(i.total)}</TD>
                </TR>
              ))}
            </TBody>
            <TFoot><TR><TD colSpan={4}>{t.common.total}</TD><TD className="text-right tabular">{m(d.total)}</TD></TR></TFoot>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="space-y-1">
              {data.payments.map(({ t: p, account }) => (
                <div key={p.id} className="text-muted-foreground">{p.date} · {account}: <span className="font-medium text-foreground">{formatMoney(p.amount, p.currency, locale)}</span></div>
              ))}
            </div>
            {debt > 0.5 ? (
              <Badge variant="warning" className="text-sm">{kind === "sale" ? t.finance.receivable : t.finance.payable}: {formatMoney(debt, ctx.baseCurrency, locale)}</Badge>
            ) : (
              <Badge variant="success" className="text-sm">{t.hr.paid}</Badge>
            )}
          </div>
          {kind === "sale" && "costBase" in d && (
            <div className="no-print grid grid-cols-3 gap-3 border-t pt-4 text-sm">
              <div><div className="text-muted-foreground">{t.inventory.cost}</div><div className="font-semibold tabular">{formatMoney(d.costBase, ctx.baseCurrency, locale)}</div></div>
              <div><div className="text-muted-foreground">{t.dashboard.grossProfit}</div><div className="font-semibold tabular">{formatMoney(num(d.totalBase) - num(d.costBase), ctx.baseCurrency, locale)}</div></div>
              <div><div className="text-muted-foreground">{t.inventory.margin}</div><div className="font-semibold tabular">{num(d.totalBase) ? (((num(d.totalBase) - num(d.costBase)) / num(d.totalBase)) * 100).toFixed(1) : 0}%</div></div>
            </div>
          )}
          {d.note && <p className="text-sm text-muted-foreground">{d.note}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
