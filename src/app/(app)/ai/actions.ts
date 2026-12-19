"use server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { tenantAction } from "@/lib/action";
import { assertFeature } from "@/lib/services/billing";
import { audit } from "@/lib/services/audit";
import { AppError } from "@/lib/errors";
import { analyzeBusiness, categorizeUncategorized, detectAnomalies, logAi, parseCommand } from "@/lib/services/ai";
import { createTransaction } from "@/lib/services/accounting";
import { moneyPosition } from "@/lib/services/reports";
import { formatMoney } from "@/lib/money";
import { addDaysISO, startOfMonthISO, todayISO } from "@/lib/utils";
import { getDict, isLocale } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";

type Reply = { ok: true; message?: string; data: { markdown: string } };

export const aiCommandAction = tenantAction(
  { permission: "ai.use", schema: z.object({ text: z.string().trim().min(1).max(1000) }), write: false },
  async ({ text }, ctx, tx): Promise<Reply> => {
    assertFeature(ctx, "ai");
    const locale = await getLocale();
    const t = getDict(isLocale(locale) ? locale : "uz");
    const today = todayISO(ctx.company.timezone);
    const cmd = await parseCommand(text);

    if (cmd.intent === "add_transaction") {
      if (!ctx.permissions.has("transactions.create")) throw new AppError("errors.forbidden");
      if (ctx.readOnly) throw new AppError("errors.readOnly");
      const currency = cmd.currency ?? ctx.baseCurrency;
      const accounts = await tx
        .select()
        .from(schema.accounts)
        .where(and(eq(schema.accounts.companyId, ctx.companyId), eq(schema.accounts.currency, currency), eq(schema.accounts.isArchived, false)))
        .orderBy(asc(schema.accounts.createdAt));
      const acc = accounts.find((a) => a.type === (cmd.account === "bank" ? "bank" : "cash")) ?? accounts[0];
      if (!acc) throw new AppError("errors.notFound", currency);
      const row = await createTransaction(tx, ctx, { type: cmd.type, date: today, accountId: acc.id, amount: cmd.amount, description: cmd.description || null, source: "ai" });
      const [cat] = row.categoryId ? await tx.select({ name: schema.categories.name }).from(schema.categories).where(eq(schema.categories.id, row.categoryId)) : [];
      await audit(tx, ctx, "create", "transaction", row.id, { via: "ai", text });
      const md = `✅ **${t.ai.created}**\n- ${cmd.type === "income" ? t.finance.income : t.finance.expense}: **${formatMoney(row.amount, row.currency, locale)}**\n- ${t.finance.account}: ${acc.name}\n- ${t.finance.category}: ${cat?.name ?? t.reports.uncategorized}\n- ${t.common.description}: ${row.description ?? "—"}`;
      await logAi(tx, ctx.companyId, ctx.userId, "command", text, md);
      return { ok: true, data: { markdown: md } };
    }
    if (cmd.intent === "balance") {
      const pos = await moneyPosition(tx, ctx.companyId, ctx.baseCurrency, today);
      const md = [`### ${t.common.balance}`, ...pos.accounts.map((a) => `- ${a.name}: **${formatMoney(a.balance, a.currency, locale)}**`), "", `${t.dashboard.cashBalance}: **${formatMoney(pos.cash, ctx.baseCurrency, locale)}** · ${t.dashboard.bankBalance}: **${formatMoney(pos.bank, ctx.baseCurrency, locale)}**`].join("\n");
      return { ok: true, data: { markdown: md } };
    }
    if (cmd.intent === "stock") {
      const rows = await tx.select().from(schema.products).where(and(eq(schema.products.companyId, ctx.companyId), eq(schema.products.isArchived, false))).orderBy(asc(schema.products.name));
      const md = [`### ${t.inventory.stock}`, ...rows.filter((p) => !cmd.query || p.name.toLowerCase().includes(cmd.query.toLowerCase())).map((p) => `- ${p.name}: **${Number(p.quantity)} ${p.unit}**${Number(p.minStock) > 0 && Number(p.quantity) <= Number(p.minStock) ? " ⚠️" : ""}`)].join("\n");
      return { ok: true, data: { markdown: md } };
    }
    const range =
      cmd.intent === "report" && cmd.period === "year" ? { from: today.slice(0, 4) + "-01-01", to: today }
      : cmd.intent === "report" && cmd.period === "week" ? { from: addDaysISO(today, -6), to: today }
      : cmd.intent === "report" && cmd.period === "today" ? { from: today, to: today }
      : { from: startOfMonthISO(today), to: today };
    const md = await analyzeBusiness(tx, { ...ctx, companyName: ctx.company.name }, range, locale, cmd.intent === "question" ? cmd.text : undefined);
    return { ok: true, data: { markdown: md } };
  },
);

export const aiToolAction = tenantAction(
  { permission: "ai.use", schema: z.object({ tool: z.enum(["analyze", "anomalies", "report", "categorize"]) }), write: false },
  async ({ tool }, ctx, tx): Promise<Reply> => {
    assertFeature(ctx, "ai");
    const locale = await getLocale();
    const t = getDict(locale);
    const today = todayISO(ctx.company.timezone);
    const month = { from: startOfMonthISO(today), to: today };
    if (tool === "categorize") {
      if (!ctx.permissions.has("finance.manage") || ctx.readOnly) throw new AppError("errors.forbidden");
      const n = await categorizeUncategorized(tx, ctx.companyId, ctx.userId);
      await audit(tx, ctx, "ai_categorize", "transaction", null, { updated: n });
      return { ok: true, data: { markdown: `✅ ${t.ai.categorized}: **${n}**` } };
    }
    if (tool === "anomalies") {
      const list = await detectAnomalies(tx, ctx.companyId, { from: addDaysISO(today, -30), to: today });
      const icon = { large_transaction: "💸", duplicate: "♊", category_spike: "📈" } as const;
      return { ok: true, data: { markdown: list.length ? [`### ${t.ai.anomalies}`, ...list.map((a) => `- ${icon[a.kind]} ${a.message}`)].join("\n") : `✅ ${t.ai.noAnomalies}` } };
    }
    if (tool === "report") {
      const prevMonthEnd = addDaysISO(startOfMonthISO(today), -1);
      const md = await analyzeBusiness(tx, { ...ctx, companyName: ctx.company.name }, { from: startOfMonthISO(prevMonthEnd), to: prevMonthEnd }, locale);
      return { ok: true, data: { markdown: md } };
    }
    return { ok: true, data: { markdown: await analyzeBusiness(tx, { ...ctx, companyName: ctx.company.name }, month, locale) } };
  },
);
