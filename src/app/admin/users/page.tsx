import { desc, sql } from "drizzle-orm";
import { schema, withSystem } from "@/db";
import { getCurrentUser } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { setSuperAdminAction } from "../actions";

export default async function AdminUsers() {
  const [t, me] = await Promise.all([getT(), getCurrentUser()]);
  const rows = await withSystem((tx) =>
    tx
      .select({
        u: { id: schema.users.id, name: schema.users.name, email: schema.users.email, isSuperAdmin: schema.users.isSuperAdmin, createdAt: schema.users.createdAt },
        companies: sql<string | null>`(select string_agg(c.name || ' (' || m.role || ')', ', ') from memberships m join companies c on c.id = m.company_id where m.user_id = "users"."id")`,
      })
      .from(schema.users)
      .orderBy(desc(schema.users.createdAt))
      .limit(500),
  );
  return (
    <>
      <PageHeader title={t.admin.users} />
      <Card className="overflow-hidden">
        <Table>
          <THead><TR><TH>{t.auth.fullName}</TH><TH>{t.common.email}</TH><TH>{t.admin.companies}</TH><TH>{t.common.date}</TH><TH /></TR></THead>
          <TBody>
            {rows.map(({ u, companies }) => (
              <TR key={u.id}>
                <TD className="font-medium">{u.name} {u.isSuperAdmin && <Badge className="ml-1">super</Badge>}</TD>
                <TD className="text-xs">{u.email}</TD>
                <TD className="max-w-sm truncate text-xs text-muted-foreground" title={companies ?? ""}>{companies ?? "—"}</TD>
                <TD className="tabular text-xs text-muted-foreground">{u.createdAt.toLocaleDateString("ru-RU")}</TD>
                <TD className="text-right">
                  {u.id !== me?.id && (
                    <ActionButton action={setSuperAdminAction} fields={{ userId: u.id, value: String(!u.isSuperAdmin) }} size="sm" variant="ghost" confirm="?">
                      {u.isSuperAdmin ? "− super admin" : "+ super admin"}
                    </ActionButton>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
