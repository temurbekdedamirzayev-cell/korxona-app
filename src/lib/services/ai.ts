import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";
import { formatMoney, num, round2 } from "@/lib/money";
import type { Locale } from "@/lib/i18n";
import { guessCategory } from "./accounting";
import { profitAndLoss, previousRange, type Range } from "./reports";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

export const aiEnabled = () => Boolean(process.env.OPENAI_API_KEY);

async function chat(messages: { role: "system" | "user"; content: string }[], json = false) {
  const res = await fetch(OPENAI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      messages,
      temperature: 0.2,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { choices: { message: { content: string } }[]; usage?: { total_tokens: number } };
  return { text: data.choices[0]?.message.content ?? "", tokens: data.usage?.total_tokens ?? 0 };
}

export async function logAi(tx: Tx, companyId: string, userId: string | null, kind: string, input: string, output: string, tokens = 0) {
  await tx.insert(schema.aiRequests).values({ companyId, userId, kind, input: input.slice(0, 4000), output: output.slice(0, 8000), tokens });
}

const LANG: Record<Locale, string> = { uz: "Uzbek (Latin script)", ru: "Russian", en: "English" };

// ─────────────────────────── Natural-language commands ───────────────────────────
export type ParsedCommand =
  | { intent: "add_transaction"; type: "income" | "expense"; amount: number; currency: string | null; description: string; account: string | null }
  | { intent: "report"; period: "today" | "week" | "month" | "year" }
  | { intent: "balance" }
  | { intent: "stock"; query: string | null }
  | { intent: "question"; text: string };

const INCOME_WORDS = ["kirim", "tushum", "daromad", "приход", "доход", "поступлен", "income", "received", "+"];
const EXPENSE_WORDS = ["chiqim", "xarajat", "to'lov", "tolov", "расход", "оплат", "потрат", "expense", "spent", "paid", "-"];
const CURRENCY_WORDS: [RegExp, string][] = [
  [/\$|usd|dollar|доллар/i, "USD"],
  [/€|eur|евро|yevro/i, "EUR"],
  [/₽|rub|рубл/i, "RUB"],
  [/₸|kzt|tenge|тенге|теңге/i, "KZT"],
  [/¥|cny|yuan|юан/i, "CNY"],
  [/aed|dirham|дирхам/i, "AED"],
  [/₺|try\b|lira|лир/i, "TRY"],
  [/£|gbp|funt|фунт/i, "GBP"],
  [/so'm|som\b|сум|uzs/i, "UZS"],
];

/** Parses amounts like "1.5mln", "250 000", "2k", "1,2 млн". */
export function parseAmount(text: string): number | null {
  const m = text
    .toLowerCase()
    .match(/(\d[\d\s.,]*)\s*(?:(mln|million|млн|миллион|ming|тыс|k|к|mlrd|млрд)(?!\p{L}))?/u);
  if (!m) return null;
  let raw = m[1]!.trim().replace(/\s/g, "");
  if (/[.,]\d{1,2}$/.test(raw) && m[2]) raw = raw.replace(",", ".");
  else if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) raw = raw.replace(/[.,]/g, "");
  else raw = raw.replace(",", ".");
  let v = Number(raw);
  if (!Number.isFinite(v)) return null;
  const mult = m[2];
  if (mult && /mlrd|млрд/.test(mult)) v *= 1e9;
  else if (mult && /mln|million|млн|миллион/.test(mult)) v *= 1e6;
  else if (mult && /ming|тыс|k|к/.test(mult)) v *= 1e3;
  return v > 0 ? v : null;
}

export function parseCommandRules(text: string): ParsedCommand {
  const t = text.trim().toLowerCase();
  if (/^\/?(balans|balance|баланс|kassa|касса)/.test(t)) return { intent: "balance" };
  if (/^\/?(qoldiq|ombor|stock|остат|склад)/.test(t)) return { intent: "stock", query: t.split(/\s+/).slice(1).join(" ") || null };
  if (/^\/?(hisobot|report|отч[её]т)/.test(t)) {
    const period = /yil|year|год/.test(t) ? "year" : /hafta|week|недел/.test(t) ? "week" : /bugun|today|сегодня/.test(t) ? "today" : "month";
    return { intent: "report", period };
  }
  const amount = parseAmount(t);
  const isIncome = INCOME_WORDS.some((w) => (w.length === 1 ? t.startsWith(w) : t.includes(w)));
  const isExpense = EXPENSE_WORDS.some((w) => (w.length === 1 ? t.startsWith(w) : t.includes(w)));
  if (amount && (isIncome || isExpense)) {
    const currency = CURRENCY_WORDS.find(([re]) => re.test(t))?.[1] ?? null;
    const description = text
      .replace(/[+\-]/, "")
      .replace(/(\d[\d\s.,]*)\s*(?:(mln|million|млн|миллион|ming|тыс|k|к|mlrd|млрд)(?!\p{L}))?/iu, "")
      .replace(new RegExp(`(?<![\\p{L}'])(${[...INCOME_WORDS, ...EXPENSE_WORDS].filter((w) => w.length > 1).join("|")})[\\p{L}']*`, "giu"), "")
      .replace(/\$|€|₽|₸|¥|£|₺|\b(usd|eur|rub|kzt|cny|aed|try|gbp|uzs)\b|so'm|сум|тенге|tenge|dirham|дирхам|yuan|юан/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    return { intent: "add_transaction", type: isExpense && !isIncome ? "expense" : "income", amount, currency, description, account: null };
  }
  return { intent: "question", text };
}

export async function parseCommand(text: string): Promise<ParsedCommand> {
  const rules = parseCommandRules(text);
  if (!aiEnabled() || rules.intent !== "question") return rules;
  try {
    const { text: out } = await chat(
      [
        {
          role: "system",
          content: `You turn short business messages (Uzbek, Russian or English) into JSON commands for an accounting app.
Return one of:
{"intent":"add_transaction","type":"income|expense","amount":number,"currency":"UZS|USD|EUR|RUB|null","description":string,"account":"cash|bank|null"}
{"intent":"report","period":"today|week|month|year"}
{"intent":"balance"}
{"intent":"stock","query":string|null}
{"intent":"question","text":string}
Amounts: "1.5 mln" = 1500000, "200 ming" = 200000. Only use add_transaction if an amount is explicit.`,
        },
        { role: "user", content: text },
      ],
      true,
    );
    const parsed = JSON.parse(out) as ParsedCommand;
    if (parsed.intent === "add_transaction" && !(Number(parsed.amount) > 0)) return rules;
    return parsed;
  } catch (e) {
    console.error("[ai.parseCommand]", e);
    return rules;
  }
}

// ─────────────────────────── Business analysis ───────────────────────────
async function metrics(tx: Tx, companyId: string, r: Range) {
  const cur = await profitAndLoss(tx, companyId, r);
  const prev = await profitAndLoss(tx, companyId, previousRange(r));
  return { cur, prev };
}

const pct = (a: number, b: number) => (b === 0 ? null : round2(((a - b) / Math.abs(b)) * 100));

export async function analyzeBusiness(
  tx: Tx,
  ctx: { companyId: string; userId: string | null; baseCurrency: string; companyName: string },
  r: Range,
  locale: Locale,
  question?: string,
) {
  const { cur, prev } = await metrics(tx, ctx.companyId, r);
  const anomalies = await detectAnomalies(tx, ctx.companyId, r);
  const facts = {
    company: ctx.companyName,
    period: r,
    currency: ctx.baseCurrency,
    current: { ...cur, incomeByCat: cur.incomeByCat.map((c) => ({ name: c.name, total: c.total })), expenseByCat: cur.expenseByCat.map((c) => ({ name: c.name ?? "—", total: c.total })) },
    previous: { revenue: prev.revenue, expenses: prev.expenses, netProfit: prev.netProfit },
    anomalies: anomalies.slice(0, 10),
  };

  if (aiEnabled()) {
    try {
      const { text, tokens } = await chat([
        {
          role: "system",
          content: `You are a senior financial analyst for small and medium businesses. Answer in ${LANG[locale]}. Use Markdown with short headings and bullet points. Base every statement strictly on the JSON data; never invent numbers. Give 3-5 concrete, actionable recommendations.`,
        },
        { role: "user", content: `${question ? `Question: ${question}\n` : "Write a performance analysis.\n"}Data:\n${JSON.stringify(facts)}` },
      ]);
      await logAi(tx, ctx.companyId, ctx.userId, question ? "question" : "analysis", question ?? "analysis", text, tokens);
      return text;
    } catch (e) {
      console.error("[ai.analyze]", e);
    }
  }
  return ruleBasedAnalysis(facts, locale);
}

type Facts = {
  currency: string;
  period: Range;
  current: Omit<Awaited<ReturnType<typeof profitAndLoss>>, "incomeByCat" | "expenseByCat"> & {
    incomeByCat: { name: string | null; total: number }[];
    expenseByCat: { name: string; total: number }[];
  };
  previous: { revenue: number; expenses: number; netProfit: number };
  anomalies: Anomaly[];
};

function ruleBasedAnalysis(f: Facts, locale: Locale) {
  const m = (v: number) => formatMoney(v, f.currency, locale);
  const L = {
    uz: { h: "Biznes tahlili", rev: "Daromad", exp: "Xarajatlar", np: "Sof foyda", margin: "Rentabellik", top: "Eng katta xarajatlar", rec: "Tavsiyalar", an: "Diqqat talab qiladi", change: "oldingi davrga nisbatan", r1: "Xarajatlar daromaddan tez o'smoqda — eng katta moddalarni qayta ko'rib chiqing.", r2: "Daromad o'smoqda — muvaffaqiyatli mahsulotlarga ko'proq e'tibor bering.", r3: "Sof foyda manfiy — zarar keltirayotgan yo'nalishlarni aniqlang va narxlarni ko'rib chiqing.", r4: "Kategoriyasiz operatsiyalarni kategoriyalang — hisobotlar aniqroq bo'ladi.", r5: "Muntazam ravishda kassa va bank qoldiqlarini solishtiring." },
    ru: { h: "Анализ бизнеса", rev: "Доходы", exp: "Расходы", np: "Чистая прибыль", margin: "Рентабельность", top: "Крупнейшие расходы", rec: "Рекомендации", an: "Требует внимания", change: "к прошлому периоду", r1: "Расходы растут быстрее доходов — пересмотрите крупнейшие статьи.", r2: "Доходы растут — усильте продвижение успешных товаров.", r3: "Чистая прибыль отрицательная — найдите убыточные направления и пересмотрите цены.", r4: "Распределите операции без категории — отчёты станут точнее.", r5: "Регулярно сверяйте остатки кассы и банка." },
    en: { h: "Business analysis", rev: "Revenue", exp: "Expenses", np: "Net profit", margin: "Margin", top: "Largest expenses", rec: "Recommendations", an: "Needs attention", change: "vs previous period", r1: "Expenses are growing faster than revenue — review the largest items.", r2: "Revenue is growing — double down on your best-selling products.", r3: "Net profit is negative — identify loss-making areas and review pricing.", r4: "Categorise uncategorised transactions for more accurate reports.", r5: "Reconcile cash and bank balances regularly." },
  }[locale];
  const c = f.current;
  const revCh = pct(c.revenue, f.previous.revenue);
  const expCh = pct(c.expenses, f.previous.expenses);
  const margin = c.revenue > 0 ? round2((c.netProfit / c.revenue) * 100) : 0;
  const ch = (v: number | null) => (v == null ? "" : ` (${v > 0 ? "+" : ""}${v}% ${L.change})`);
  const lines = [
    `### ${L.h}: ${f.period.from} — ${f.period.to}`,
    `- **${L.rev}:** ${m(c.revenue)}${ch(revCh)}`,
    `- **${L.exp}:** ${m(c.expenses)}${ch(expCh)}`,
    `- **${L.np}:** ${m(c.netProfit)}`,
    `- **${L.margin}:** ${margin}%`,
  ];
  const top = [...c.expenseByCat].sort((a, b) => b.total - a.total).slice(0, 3);
  if (top.length) lines.push("", `#### ${L.top}`, ...top.map((x) => `- ${x.name}: ${m(x.total)}`));
  if (f.anomalies.length) lines.push("", `#### ${L.an}`, ...f.anomalies.slice(0, 5).map((a) => `- ${a.message}`));
  const recs: string[] = [];
  if (expCh != null && revCh != null && expCh > revCh) recs.push(L.r1);
  if (revCh != null && revCh > 0) recs.push(L.r2);
  if (c.netProfit < 0) recs.push(L.r3);
  if (c.expenseByCat.some((x) => !x.name || x.name === "—")) recs.push(L.r4);
  recs.push(L.r5);
  lines.push("", `#### ${L.rec}`, ...recs.map((r) => `- ${r}`));
  return lines.join("\n");
}

// ─────────────────────────── Anomaly detection ───────────────────────────
export type Anomaly = { kind: "large_transaction" | "duplicate" | "category_spike"; message: string; transactionId?: string; amount: number };

/**
 * Statistical checks, no AI needed:
 *  - single expense > mean + 3σ of the trailing 180 days (min 10 samples)
 *  - same amount + account + day entered twice
 *  - category spend this period > 2× its average of the previous 3 equal periods
 */
export async function detectAnomalies(tx: Tx, companyId: string, r: Range): Promise<Anomaly[]> {
  const out: Anomaly[] = [];
  const large = await tx.execute<{ id: string; amount_base: string; date: string; description: string | null; mean: string; sd: string }>(sql`
    with stats as (
      select avg(amount_base) mean, stddev_samp(amount_base) sd, count(*) n from transactions
      where company_id = ${companyId} and type = 'expense' and date > (${r.to}::date - 180)
    )
    select t.id, t.amount_base, t.date::text date, t.description, s.mean, s.sd from transactions t, stats s
    where t.company_id = ${companyId} and t.type = 'expense' and t.date between ${r.from} and ${r.to}
      and s.n >= 10 and t.amount_base > s.mean + 3 * coalesce(s.sd, 0)
    order by t.amount_base desc limit 10`);
  for (const x of large.rows)
    out.push({
      kind: "large_transaction",
      transactionId: x.id,
      amount: num(x.amount_base),
      message: `${x.date}: ${round2(num(x.amount_base)).toLocaleString()} — ${x.description ?? ""} (≈ ${round2(num(x.amount_base) / Math.max(num(x.mean), 1))}× avg)`,
    });

  const dups = await tx.execute<{ date: string; amount: string; currency: string; n: string; description: string | null }>(sql`
    select date::text date, amount, currency, count(*) n, max(description) description from transactions
    where company_id = ${companyId} and date between ${r.from} and ${r.to} and source in ('manual','telegram','ai')
    group by date, account_id, type, amount, currency having count(*) > 1 limit 10`);
  for (const d of dups.rows)
    out.push({ kind: "duplicate", amount: num(d.amount), message: `${d.date}: ${d.n}× ${num(d.amount).toLocaleString()} ${d.currency} — ${d.description ?? ""}` });

  const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 86_400_000) + 1;
  const spikes = await tx.execute<{ name: string; cur: string; avg_prev: string }>(sql`
    with cur as (
      select category_id, sum(amount_base) s from transactions
      where company_id = ${companyId} and type='expense' and date between ${r.from} and ${r.to} and category_id is not null group by 1
    ), prev as (
      select category_id, sum(amount_base) / 3 s from transactions
      where company_id = ${companyId} and type='expense' and category_id is not null
        and date >= (${r.from}::date - ${days * 3}::int) and date < ${r.from}::date group by 1
    )
    select c.name, cur.s cur, prev.s avg_prev from cur join prev using (category_id) join categories c on c.id = cur.category_id
    where prev.s > 0 and cur.s > prev.s * 2 order by cur.s / prev.s desc limit 5`);
  for (const s of spikes.rows)
    out.push({
      kind: "category_spike",
      amount: num(s.cur),
      message: `${s.name}: ${round2(num(s.cur)).toLocaleString()} (${round2(num(s.cur) / num(s.avg_prev))}× avg)`,
    });
  return out;
}

// ─────────────────────────── Expense categorisation ───────────────────────────
/** Categorises up to 100 uncategorised direct transactions. Returns the number updated. */
export async function categorizeUncategorized(tx: Tx, companyId: string, userId: string | null) {
  const rows = await tx
    .select({ id: schema.transactions.id, type: schema.transactions.type, description: schema.transactions.description })
    .from(schema.transactions)
    .where(
      and(
        eq(schema.transactions.companyId, companyId),
        isNull(schema.transactions.categoryId),
        isNull(schema.transactions.counterpartyId),
        sql`${schema.transactions.type} <> 'transfer'`,
        sql`${schema.transactions.source} in ('manual','telegram','ai')`,
        sql`coalesce(${schema.transactions.description}, '') <> ''`,
      ),
    )
    .limit(100);
  if (!rows.length) return 0;
  const cats = await tx
    .select({ id: schema.categories.id, name: schema.categories.name, type: schema.categories.type })
    .from(schema.categories)
    .where(eq(schema.categories.companyId, companyId));

  let mapping: Record<string, string> = {};
  if (aiEnabled()) {
    try {
      const { text, tokens } = await chat(
        [
          {
            role: "system",
            content:
              'Assign each transaction to the best matching category id of the same type. Reply JSON {"result":{"<transaction id>":"<category id>"}}. Skip a transaction if nothing fits.',
          },
          { role: "user", content: JSON.stringify({ categories: cats, transactions: rows }) },
        ],
        true,
      );
      mapping = (JSON.parse(text) as { result: Record<string, string> }).result ?? {};
      await logAi(tx, companyId, userId, "categorize", `${rows.length} transactions`, text, tokens);
    } catch (e) {
      console.error("[ai.categorize]", e);
    }
  }
  const validIds = new Map(cats.map((c) => [c.id, c.type]));
  let updated = 0;
  for (const r of rows) {
    let catId: string | null = mapping[r.id] ?? null;
    if (!catId || validIds.get(catId) !== r.type) catId = await guessCategory(tx, companyId, r.type as "income" | "expense", r.description ?? "");
    if (catId) {
      await tx.update(schema.transactions).set({ categoryId: catId }).where(eq(schema.transactions.id, r.id));
      updated++;
    }
  }
  return updated;
}
