import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { AppError } from "@/lib/errors";
import { num, round2, toDb } from "@/lib/money";
import { getRate } from "./rates";
import { assertBranch } from "./branches";

export type SvcCtx = { companyId: string; userId: string | null; baseCurrency: string };

type TxSource = (typeof schema.txSourceEnum.enumValues)[number];

export type NewTransaction = {
  type: "income" | "expense" | "transfer";
  date: string;
  accountId: string;
  toAccountId?: string | null;
  /** in the account's currency */
  amount: number;
  /** transfers between currencies: amount credited to the target account */
  toAmount?: number | null;
  categoryId?: string | null;
  counterpartyId?: string | null;
  /** branch for the branch P&L; defaults to the account's branch */
  branchId?: string | null;
  description?: string | null;
  source?: TxSource;
  refType?: string | null;
  refId?: string | null;
};

/** Balance of each account in its own currency. Pass ids to restrict. */
export async function accountBalances(tx: Tx, companyId: string, ids?: string[]) {
  const res = await tx.execute<{ id: string; balance: string }>(sql`
    select a.id,
      a.opening_balance
      + coalesce((select sum(case
            when t.type = 'income' and t.account_id = a.id then t.amount
            when t.type = 'expense' and t.account_id = a.id then -t.amount
            when t.type = 'transfer' and t.account_id = a.id then -t.amount
            when t.type = 'transfer' and t.to_account_id = a.id then t.to_amount
            else 0 end)
          from transactions t
          where t.company_id = a.company_id and (t.account_id = a.id or t.to_account_id = a.id)), 0) as balance
    from accounts a
    where a.company_id = ${companyId}
    ${ids && ids.length ? sql`and a.id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``}`);
  return new Map(res.rows.map((r) => [r.id, num(r.balance)]));
}

async function lockAccount(tx: Tx, companyId: string, accountId: string) {
  const res = await tx.execute<{ id: string; currency: string; name: string; branch_id: string | null }>(
    sql`select id, currency, name, branch_id from accounts where id = ${accountId} and company_id = ${companyId} and not is_archived for update`,
  );
  const acc = res.rows[0];
  if (!acc) throw new AppError("errors.notFound");
  return acc;
}

/** Rule-based categorisation by keyword (used when AI is unavailable or as a first pass). */
export async function guessCategory(tx: Tx, companyId: string, type: "income" | "expense", text: string) {
  if (!text) return null;
  const cats = await tx
    .select({ id: schema.categories.id, name: schema.categories.name, keywords: schema.categories.keywords })
    .from(schema.categories)
    .where(and(eq(schema.categories.companyId, companyId), eq(schema.categories.type, type)));
  const hay = text.toLowerCase();
  for (const c of cats) {
    const words = [c.name, ...(c.keywords ?? "").split(",")].map((w) => w.trim().toLowerCase()).filter((w) => w.length > 2);
    if (words.some((w) => hay.includes(w))) return c.id;
  }
  return null;
}

/**
 * The single entry point for money movement. Converts to base currency, locks the
 * account row (serialising concurrent writes) and refuses to overdraw it.
 */
export async function createTransaction(tx: Tx, ctx: SvcCtx, input: NewTransaction) {
  if (!(input.amount > 0)) throw new AppError("errors.validation");
  const acc = await lockAccount(tx, ctx.companyId, input.accountId);
  const rate = await getRate(tx, ctx.companyId, ctx.baseCurrency, acc.currency, input.date);
  const amount = round2(input.amount);
  const amountBase = round2(amount * rate);

  let toAmount: number | null = null;
  if (input.type === "transfer") {
    if (!input.toAccountId || input.toAccountId === input.accountId) throw new AppError("errors.validation");
    const to = await lockAccount(tx, ctx.companyId, input.toAccountId);
    if (to.currency === acc.currency) toAmount = amount;
    else if (input.toAmount && input.toAmount > 0) toAmount = round2(input.toAmount);
    else {
      const toRate = await getRate(tx, ctx.companyId, ctx.baseCurrency, to.currency, input.date);
      toAmount = round2(amountBase / toRate);
    }
  }

  if (input.type !== "income") {
    const bal = (await accountBalances(tx, ctx.companyId, [acc.id])).get(acc.id) ?? 0;
    if (bal + 1e-9 < amount) throw new AppError("finance.insufficientFunds", `${acc.name}: ${bal.toFixed(2)} ${acc.currency}`);
  }

  const branchId = input.branchId !== undefined ? input.branchId : acc.branch_id;
  if (input.branchId) await assertBranch(tx, ctx.companyId, input.branchId);

  let categoryId = input.categoryId ?? null;
  if (!categoryId && input.type !== "transfer" && !input.counterpartyId && input.description) {
    categoryId = await guessCategory(tx, ctx.companyId, input.type, input.description);
  }

  const [row] = await tx
    .insert(schema.transactions)
    .values({
      companyId: ctx.companyId,
      type: input.type,
      date: input.date,
      accountId: acc.id,
      toAccountId: input.type === "transfer" ? input.toAccountId : null,
      amount: toDb(amount),
      currency: acc.currency,
      rate: rate.toFixed(12),
      amountBase: toDb(amountBase),
      toAmount: toAmount == null ? null : toDb(toAmount),
      categoryId: input.type === "transfer" ? null : categoryId,
      counterpartyId: input.counterpartyId ?? null,
      branchId: branchId ?? null,
      description: input.description ?? null,
      source: input.source ?? "manual",
      refType: input.refType ?? null,
      refId: input.refId ?? null,
      createdBy: ctx.userId,
    })
    .returning();
  return row!;
}

/**
 * Posts a transaction parsed from free text (AI chat, Telegram). Picks the account
 * the way a person would: the requested currency and type first (cash unless "bank"
 * was said), and for an expense the first such account that can cover it. When the
 * company has no account in the requested currency the amount is booked in the
 * base currency at that day's rate, keeping the original amount in the description.
 */
export async function postCommandTransaction(
  tx: Tx,
  ctx: SvcCtx,
  cmd: { type: "income" | "expense"; amount: number; currency: string | null; description: string | null; account: string | null },
  date: string,
  source: TxSource,
) {
  const currency = cmd.currency ?? ctx.baseCurrency;
  const all = await tx
    .select()
    .from(schema.accounts)
    .where(and(eq(schema.accounts.companyId, ctx.companyId), eq(schema.accounts.isArchived, false)))
    .orderBy(asc(schema.accounts.createdAt));
  let candidates = all.filter((a) => a.currency === currency);
  let amount = cmd.amount;
  let description = cmd.description || null;
  if (!candidates.length && currency !== ctx.baseCurrency) {
    const rate = await getRate(tx, ctx.companyId, ctx.baseCurrency, currency, date);
    amount = round2(cmd.amount * rate);
    description = `${description ?? ""} (${cmd.amount} ${currency})`.trim();
    candidates = all.filter((a) => a.currency === ctx.baseCurrency);
  }
  if (!candidates.length) throw new AppError("errors.notFound", currency);
  const order = cmd.account === "bank" ? ["bank", "card", "cash"] : ["cash", "card", "bank"];
  candidates.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  let acc = candidates[0]!;
  if (cmd.type === "expense") {
    const bal = await accountBalances(tx, ctx.companyId, candidates.map((a) => a.id));
    acc = candidates.find((a) => (bal.get(a.id) ?? 0) + 1e-9 >= amount) ?? acc;
  }
  const row = await createTransaction(tx, ctx, { type: cmd.type, date, accountId: acc.id, amount, description, source });
  return { row, acc };
}

/** Only directly-entered transactions may be deleted; derived ones belong to their document. */
export async function deleteTransaction(tx: Tx, companyId: string, id: string) {
  const [row] = await tx
    .delete(schema.transactions)
    .where(
      and(
        eq(schema.transactions.id, id),
        eq(schema.transactions.companyId, companyId),
        inArray(schema.transactions.source, ["manual", "telegram", "ai"]),
      ),
    )
    .returning();
  if (!row) throw new AppError("errors.notFound");
  return row;
}

export async function systemCategory(tx: Tx, companyId: string, key: string) {
  const [c] = await tx
    .select({ id: schema.categories.id })
    .from(schema.categories)
    .where(and(eq(schema.categories.companyId, companyId), eq(schema.categories.systemKey, key)));
  return c?.id ?? null;
}

/** Receivables / payables per counterparty in base currency. */
export async function counterpartyBalances(tx: Tx, companyId: string) {
  const res = await tx.execute<{ id: string; name: string; type: string; receivable: string; payable: string }>(sql`
    select c.id, c.name, c.type,
      coalesce((select sum(total_base) from sales s where s.counterparty_id = c.id), 0)
        - coalesce((select sum(amount_base) from transactions t
             where t.counterparty_id = c.id and t.type = 'income' and t.category_id is null), 0) as receivable,
      coalesce((select sum(total_base) from purchases p where p.counterparty_id = c.id), 0)
        - coalesce((select sum(amount_base) from transactions t
             where t.counterparty_id = c.id and t.type = 'expense' and t.category_id is null), 0) as payable
    from counterparties c where c.company_id = ${companyId}
    order by c.name`);
  return res.rows.map((r) => ({ ...r, receivable: num(r.receivable), payable: num(r.payable) }));
}

export const DEFAULT_CATEGORIES: { name: Record<"uz" | "ru" | "en", string>; type: "income" | "expense"; color: string; keywords: string; systemKey?: string }[] = [
  { name: { uz: "Xizmatlar", ru: "Услуги", en: "Services" }, type: "income", color: "#16a34a", keywords: "xizmat,услуг,service" },
  { name: { uz: "Boshqa daromad", ru: "Прочий доход", en: "Other income" }, type: "income", color: "#0ea5e9", keywords: "" },
  { name: { uz: "Ijara", ru: "Аренда", en: "Rent" }, type: "expense", color: "#f97316", keywords: "ijara,аренд,rent,ofis,офис" },
  { name: { uz: "Kommunal", ru: "Коммунальные", en: "Utilities" }, type: "expense", color: "#eab308", keywords: "svet,gaz,suv,elektr,свет,газ,вода,электр,utility,internet,интернет" },
  { name: { uz: "Transport", ru: "Транспорт", en: "Transport" }, type: "expense", color: "#8b5cf6", keywords: "benzin,yoqilg'i,taksi,бензин,топлив,такси,fuel,taxi,dostavka,доставк" },
  { name: { uz: "Ish haqi", ru: "Зарплата", en: "Salaries" }, type: "expense", color: "#ef4444", keywords: "oylik,maosh,зарплат,salary", systemKey: "salary" },
  { name: { uz: "Soliqlar", ru: "Налоги", en: "Taxes" }, type: "expense", color: "#64748b", keywords: "soliq,налог,tax,qqs,ндс" },
  { name: { uz: "Marketing", ru: "Маркетинг", en: "Marketing" }, type: "expense", color: "#ec4899", keywords: "reklama,реклам,marketing,smm,target" },
  { name: { uz: "Xo'jalik xarajatlari", ru: "Хозрасходы", en: "Office supplies" }, type: "expense", color: "#14b8a6", keywords: "kanstovar,канцтовар,supplies,tozalash" },
  { name: { uz: "Boshqa xarajat", ru: "Прочие расходы", en: "Other expenses" }, type: "expense", color: "#94a3b8", keywords: "" },
];
