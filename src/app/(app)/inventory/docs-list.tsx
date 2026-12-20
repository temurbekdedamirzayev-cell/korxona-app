import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { FileText } from "lucide-react";
import { schema, type Tx } from "@/db";
import { formatMoney, num } from "@/lib/money";
import type { Dict, Locale } from "@/lib/i18n";
import { EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

/** Sales and purchases share one list layout; paid amount is derived from settlements. */
export async function loadDocs(tx: Tx, companyId: string, kind: "sale" | "purchase") {
  const D = kind === "sale" ? schema.sales : schema.purchases;
  return tx
    .select({
      id: D.id, number: D.number, date: D.date, currency: D.currency, total: D.total, totalBase: D.totalBase,
      cost: kind === "sale" ? schema.sales.costBase : sql<string>`0`,
      cp: schema.counterparties.name,
      branch: schema.branches.name,
      paidBase: sql<string>`coalesce((select sum(amount_base) from transactions t where t.ref_type = ${kind} and t.ref_id = ${sql.raw(`"${kind === "sale" ? "sales" : "purchases"}"."id"`)}), 0)`,
      lines: sql<number>`(select count(*) from ${sql.raw(kind === "sale" ? "sale_items" : "purchase_items")} i where i.${sql.raw(kind === "sale" ? "sale_id" : "purchase_id")} = ${sql.raw(`"${kind === "sale" ? "sales" : "purchases"}"."id"`)})::int`,
    })
    .from(D)
    .leftJoin(schema.counterparties, eq(schema.counterparties.id, D.counterpartyId))
    .innerJoin(schema.branches, eq(schema.branches.id, D.branchId))
    .where(eq(D.companyId, companyId))
    .orderBy(desc(D.date), desc(D.number))
    .limit(200);
}

export function DocsTable({ rows, kind, t, locale, base }: { rows: Awaited<ReturnType<typeof loadDocs>>; kind: "sale" | "purchase"; t: Dict; locale: Locale; base: string }) {
  if (!rows.length) return <Card><EmptyState title={t.common.noData} icon={<FileText />} /></Card>;
  return (
    <Card className="overflow-hidden">
      <Table>
        <THead>
          <TR>
            <TH>{t.inventory.number}</TH><TH>{t.common.date}</TH><TH>{t.inventory.branch}</TH><TH>{kind === "sale" ? t.inventory.customer : t.inventory.supplier}</TH>
            <TH className="text-right">{t.common.total}</TH>
            {kind === "sale" && <TH className="text-right">{t.inventory.margin}</TH>}
            <TH>{t.common.status}</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((r) => {
            const debt = num(r.totalBase) - num(r.paidBase);
            const margin = num(r.totalBase) ? ((num(r.totalBase) - num(r.cost)) / num(r.totalBase)) * 100 : 0;
            return (
              <TR key={r.id}>
                <TD><Link href={`/inventory/${kind === "sale" ? "sales" : "purchases"}/${r.id}`} className="font-medium text-primary hover:underline">#{r.number}</Link></TD>
                <TD className="whitespace-nowrap tabular text-muted-foreground">{r.date}</TD>
                <TD className="whitespace-nowrap text-muted-foreground">{r.branch}</TD>
                <TD>{r.cp ?? "—"} <span className="text-xs text-muted-foreground">· {r.lines} {t.common.items.toLowerCase()}</span></TD>
                <TD className="whitespace-nowrap text-right font-semibold tabular">{formatMoney(r.total, r.currency, locale)}</TD>
                {kind === "sale" && <TD className="text-right tabular text-muted-foreground">{margin.toFixed(1)}%</TD>}
                <TD>
                  {debt > 0.5 ? (
                    <Badge variant="warning">{kind === "sale" ? t.finance.receivable : t.finance.payable}: {formatMoney(debt, base, locale)}</Badge>
                  ) : (
                    <Badge variant="success">{t.hr.paid}</Badge>
                  )}
                </TD>
              </TR>
            );
          })}
        </TBody>
      </Table>
    </Card>
  );
}
