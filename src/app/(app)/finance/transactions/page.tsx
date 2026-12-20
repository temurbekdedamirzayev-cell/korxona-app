import { and, count, desc, eq, gte, ilike, lte, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Trash2, ArrowLeftRight } from "lucide-react";
import { schema, withTenant } from "@/db";
import { requirePagePermission } from "@/lib/auth/context";
import { getLocale, getT } from "@/lib/i18n/server";
import { formatMoney, num } from "@/lib/money";
import { todayISO } from "@/lib/utils";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, NativeSelect } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/form";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Pagination, pageNum, str } from "@/components/pagination";
import { financeOptions } from "../options";
import { TransactionDialog } from "../forms";
import { deleteTransactionAction } from "../actions";

const PAGE = 50;

export default async function TransactionsPage(props: PageProps<"/finance/transactions">) {
  const ctx = await requirePagePermission("transactions.create");
  const [t, locale, sp] = await Promise.all([getT(), getLocale(), props.searchParams]);
  const f = { type: str(sp.type), account: str(sp.account), category: str(sp.category), from: str(sp.from), to: str(sp.to), q: str(sp.q) };
  const page = pageNum(sp.page);
  const today = todayISO(ctx.company.timezone);
  const toAcc = alias(schema.accounts, "to_acc");

  const data = await withTenant(ctx.companyId, async (tx) => {
    const T = schema.transactions;
    const where: SQL[] = [eq(T.companyId, ctx.companyId)];
    if (f.type === "income" || f.type === "expense" || f.type === "transfer") where.push(eq(T.type, f.type));
    if (f.account) where.push(sql`(${T.accountId} = ${f.account} or ${T.toAccountId} = ${f.account})`);
    if (f.category === "none") where.push(sql`${T.categoryId} is null and ${T.type} <> 'transfer'`);
    else if (f.category) where.push(eq(T.categoryId, f.category));
    if (f.from) where.push(gte(T.date, f.from));
    if (f.to) where.push(lte(T.date, f.to));
    if (f.q) where.push(ilike(T.description, `%${f.q}%`));
    const cond = and(...where);
    const rows = await tx
      .select({ t: T, account: schema.accounts.name, toAccount: toAcc.name, category: schema.categories.name, color: schema.categories.color, cp: schema.counterparties.name })
      .from(T)
      .innerJoin(schema.accounts, eq(schema.accounts.id, T.accountId))
      .leftJoin(toAcc, eq(toAcc.id, T.toAccountId))
      .leftJoin(schema.categories, eq(schema.categories.id, T.categoryId))
      .leftJoin(schema.counterparties, eq(schema.counterparties.id, T.counterpartyId))
      .where(cond)
      .orderBy(desc(T.date), desc(T.createdAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    const [agg] = await tx
      .select({
        n: count(),
        income: sql<string>`coalesce(sum(case when ${T.type}='income' then ${T.amountBase} end),0)`,
        expense: sql<string>`coalesce(sum(case when ${T.type}='expense' then ${T.amountBase} end),0)`,
      })
      .from(T)
      .where(cond);
    const opts = await financeOptions(tx, ctx.companyId);
    return { rows, agg: agg!, opts };
  });
  const canDelete = ctx.permissions.has("finance.manage") && !ctx.readOnly;
  const m = (v: string | number, c = ctx.baseCurrency) => formatMoney(v, c, locale);

  return (
    <>
      <PageHeader title={t.nav.transactions}>
        <TransactionDialog accounts={data.opts.accounts} categories={data.opts.categories} counterparties={data.opts.counterparties} branches={data.opts.branches} today={today} canTransfer={ctx.permissions.has("finance.manage")} />
      </PageHeader>

      <Card className="mb-4 p-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <Input name="q" placeholder={t.common.search} defaultValue={f.q} className="lg:col-span-2" />
          <NativeSelect name="type" defaultValue={f.type ?? ""}>
            <option value="">{t.common.type}: {t.common.all}</option>
            <option value="income">{t.finance.income}</option>
            <option value="expense">{t.finance.expense}</option>
            <option value="transfer">{t.finance.transfer}</option>
          </NativeSelect>
          <NativeSelect name="account" defaultValue={f.account ?? ""}>
            <option value="">{t.finance.account}: {t.common.all}</option>
            {data.opts.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </NativeSelect>
          <NativeSelect name="category" defaultValue={f.category ?? ""}>
            <option value="">{t.finance.category}: {t.common.all}</option>
            <option value="none">{t.reports.uncategorized}</option>
            {data.opts.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </NativeSelect>
          <div className="flex gap-2 lg:col-span-2">
            <Input type="date" name="from" defaultValue={f.from} aria-label={t.common.from} />
            <Input type="date" name="to" defaultValue={f.to} aria-label={t.common.to} />
            <Button type="submit" variant="secondary">{t.common.filter}</Button>
          </div>
        </form>
      </Card>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><div className="text-xs text-muted-foreground">{t.finance.income}</div><div className="text-lg font-semibold text-success tabular">{m(data.agg.income)}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">{t.finance.expense}</div><div className="text-lg font-semibold text-destructive tabular">{m(data.agg.expense)}</div></Card>
        <Card className="p-4"><div className="text-xs text-muted-foreground">{t.reports.net}</div><div className="text-lg font-semibold tabular">{m(num(data.agg.income) - num(data.agg.expense))}</div></Card>
      </div>

      <Card className="overflow-hidden">
        {data.rows.length === 0 ? (
          <EmptyState title={t.common.noData} icon={<ArrowLeftRight />} />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>{t.common.date}</TH>
                <TH>{t.common.description}</TH>
                <TH>{t.finance.category}</TH>
                <TH>{t.finance.account}</TH>
                <TH>{t.finance.source}</TH>
                <TH className="text-right">{t.common.amount}</TH>
                <TH className="text-right">{t.finance.amountBase}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {data.rows.map(({ t: r, account, toAccount, category, color, cp }) => (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap text-muted-foreground tabular">{r.date}</TD>
                  <TD className="max-w-72">
                    <div className="truncate font-medium">{r.description || (r.type === "transfer" ? t.finance.transfer : "—")}</div>
                    {cp && <div className="truncate text-xs text-muted-foreground">{cp}</div>}
                  </TD>
                  <TD>
                    {category ? (
                      <Badge variant="outline"><span className="size-1.5 rounded-full" style={{ background: color ?? undefined }} />{category}</Badge>
                    ) : r.type !== "transfer" && !cp && r.source !== "sale" && r.source !== "purchase" ? (
                      <Badge variant="warning">{t.reports.uncategorized}</Badge>
                    ) : null}
                  </TD>
                  <TD className="whitespace-nowrap text-sm">{account}{toAccount && <span className="text-muted-foreground"> → {toAccount}</span>}</TD>
                  <TD><Badge variant="secondary">{t.finance.sources[r.source]}</Badge></TD>
                  <TD className={`whitespace-nowrap text-right font-semibold tabular ${r.type === "income" ? "text-success" : r.type === "expense" ? "text-destructive" : ""}`}>
                    {r.type === "income" ? "+" : r.type === "expense" ? "−" : ""}{m(r.amount, r.currency)}
                  </TD>
                  <TD className="whitespace-nowrap text-right text-muted-foreground tabular">{r.currency !== ctx.baseCurrency ? m(r.amountBase) : ""}</TD>
                  <TD className="w-10 text-right">
                    {canDelete && ["manual", "telegram", "ai"].includes(r.source) && (
                      <ActionButton action={deleteTransactionAction} fields={{ id: r.id }} confirm={t.common.confirmDelete} size="icon" className="size-8 text-muted-foreground hover:text-destructive">
                        <Trash2 />
                      </ActionButton>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE} total={data.agg.n} basePath="/finance/transactions" params={f} />
      </Card>
    </>
  );
}
