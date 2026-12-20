import { asc, eq, sql } from "drizzle-orm";
import { Trash2, Lock } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getT } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActionButton } from "@/components/ui/form";
import { CategoryDialog } from "../forms";
import { deleteCategoryAction } from "../actions";

export default async function CategoriesPage() {
  const ctx = await requirePagePermission("finance.manage");
  const t = await getT();
  const rows = await withTenant(ctx.companyId, (tx) =>
    tx
      .select({ c: schema.categories, used: sql<number>`(select count(*) from transactions t where t.category_id = "categories"."id")::int` })
      .from(schema.categories)
      .where(eq(schema.categories.companyId, ctx.companyId))
      .orderBy(asc(schema.categories.name)),
  );
  const col = (type: "income" | "expense") => (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{type === "income" ? t.finance.income : t.finance.expense}</CardTitle>
        {!ctx.readOnly && <CategoryDialog type={type} />}
      </CardHeader>
      <CardContent className="grid gap-1">
        {rows.filter((r) => r.c.type === type).map(({ c, used }) => (
          <div key={c.id} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/50">
            <span className="size-3 rounded-full" style={{ background: c.color }} />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{c.name}</div>
              {c.keywords && <div className="truncate text-xs text-muted-foreground">{c.keywords}</div>}
            </div>
            <span className="text-xs text-muted-foreground tabular">{used}</span>
            {c.systemKey ? (
              <Lock className="size-4 text-muted-foreground" />
            ) : (
              !ctx.readOnly && (
                <ActionButton action={deleteCategoryAction} fields={{ id: c.id }} confirm={t.common.confirmDelete} size="icon" className="size-8 text-muted-foreground hover:text-destructive">
                  <Trash2 />
                </ActionButton>
              )
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
  return (
    <>
      <PageHeader title={t.nav.categories} description={t.finance.keywordsHint} />
      <div className="grid gap-4 lg:grid-cols-2">{col("income")}{col("expense")}</div>
    </>
  );
}
