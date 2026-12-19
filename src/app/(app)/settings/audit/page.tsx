import { count, desc, eq } from "drizzle-orm";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Pagination, pageNum } from "@/components/pagination";

const PAGE = 50;

export default async function AuditPage(props: PageProps<"/settings/audit">) {
  const ctx = await requirePagePermission("audit.view");
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const page = pageNum(sp.page);
  const data = await withTenant(ctx.companyId, async (tx) => {
    const rows = await tx
      .select({ a: schema.auditLogs, name: schema.users.name })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
      .where(eq(schema.auditLogs.companyId, ctx.companyId))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    const [c] = await tx.select({ n: count() }).from(schema.auditLogs).where(eq(schema.auditLogs.companyId, ctx.companyId));
    return { rows, n: c?.n ?? 0 };
  });
  const tone = (a: string) => (a.startsWith("delete") || a.startsWith("remove") ? "destructive" : a.startsWith("create") || a.startsWith("add") ? "success" : "secondary");
  return (
    <>
      <PageHeader title={t.audit.title} />
      <Card className="overflow-hidden">
        <Table>
          <THead><TR><TH>{t.common.date}</TH><TH>{t.audit.user}</TH><TH>{t.audit.action}</TH><TH>{t.audit.entity}</TH><TH>Data</TH><TH>IP</TH></TR></THead>
          <TBody>
            {data.rows.map(({ a, name }) => (
              <TR key={a.id}>
                <TD className="whitespace-nowrap tabular text-muted-foreground">{a.createdAt.toLocaleString(locale === "en" ? "en-GB" : "ru-RU")}</TD>
                <TD className="font-medium">{name ?? "—"}</TD>
                <TD><Badge variant={tone(a.action)}>{a.action}</Badge></TD>
                <TD className="font-mono text-xs">{a.entity}</TD>
                <TD className="max-w-md truncate font-mono text-xs text-muted-foreground" title={a.data ? JSON.stringify(a.data) : ""}>{a.data ? JSON.stringify(a.data) : ""}</TD>
                <TD className="font-mono text-xs text-muted-foreground">{a.ip}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        <Pagination page={page} pageSize={PAGE} total={data.n} basePath="/settings/audit" params={{}} />
      </Card>
    </>
  );
}
