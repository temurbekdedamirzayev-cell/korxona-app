import { asc, eq, inArray } from "drizzle-orm";
import { Trash2 } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { ROLE_PERMISSIONS, PERMISSIONS, ROLES } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AddMemberDialog, RoleSelect } from "../forms";
import { removeMemberAction } from "../actions";

export default async function MembersPage() {
  const ctx = await requirePagePermission("members.manage");
  const t = await getT();
  const rows = await withTenant(ctx.companyId, async (tx) => {
    const ms = await tx.select().from(schema.memberships).where(eq(schema.memberships.companyId, ctx.companyId)).orderBy(asc(schema.memberships.createdAt));
    const ids = ms.map((m) => m.userId);
    const users = ids.length
      ? await tx.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).where(inArray(schema.users.id, ids))
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    return ms.map((m) => ({ ...m, user: byId.get(m.userId)! }));
  });
  const limit = ctx.plan?.limits.maxUsers;
  return (
    <>
      <PageHeader title={t.settings.members} description={`${rows.length}${limit ? ` / ${limit}` : ""} ${t.billing.limits.users.toLowerCase()}`}>
        {!ctx.readOnly && <AddMemberDialog />}
      </PageHeader>
      <Card className="mb-6 overflow-hidden">
        <Table>
          <THead><TR><TH>{t.auth.fullName}</TH><TH>{t.common.email}</TH><TH>{t.common.role}</TH><TH /></TR></THead>
          <TBody>
            {rows.map((m) => (
              <TR key={m.id}>
                <TD className="font-medium">{m.user.name}{m.userId === ctx.userId && <Badge variant="outline" className="ml-2">you</Badge>}</TD>
                <TD className="text-muted-foreground">{m.user.email}</TD>
                <TD>{m.role === "owner" || ctx.readOnly || m.userId === ctx.userId ? <Badge>{t.roles[m.role]}</Badge> : <RoleSelect id={m.id} role={m.role} />}</TD>
                <TD className="w-12 text-right">
                  {m.role !== "owner" && m.userId !== ctx.userId && !ctx.readOnly && (
                    <ActionButton action={removeMemberAction} fields={{ id: m.id }} confirm={t.common.confirmDelete} size="icon" className="size-8 text-muted-foreground hover:text-destructive"><Trash2 /></ActionButton>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t.common.role} × permissions</CardTitle></CardHeader>
        <CardContent className="px-0">
          <Table>
            <THead><TR><TH />{ROLES.map((r) => <TH key={r} className="text-center">{t.roles[r]}</TH>)}</TR></THead>
            <TBody>
              {PERMISSIONS.map((p) => (
                <TR key={p}>
                  <TD className="font-mono text-xs">{p}</TD>
                  {ROLES.map((r) => <TD key={r} className="text-center">{ROLE_PERMISSIONS[r].has(p) ? "✓" : <span className="text-muted-foreground/40">—</span>}</TD>)}
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
