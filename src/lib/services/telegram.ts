import "server-only";
import { and, asc, eq, ilike, isNotNull, sql } from "drizzle-orm";
import { schema, withSystem, withTenant, type Tx } from "@/db";
import { decrypt, encrypt, randomToken, safeEqual } from "@/lib/crypto";
import { ROLE_PERMISSIONS, type Permission, type Role } from "@/lib/auth/permissions";
import { getDict, isLocale, type Locale } from "@/lib/i18n";
import { AppError, translate } from "@/lib/errors";
import { formatMoney, formatNumber } from "@/lib/money";
import { startOfMonthISO, todayISO, addDaysISO, endOfMonthISO } from "@/lib/utils";
import { subscriptionState } from "./billing-state";
import { createTransaction } from "./accounting";
import { parseCommand, analyzeBusiness } from "./ai";
import { moneyPosition, profitAndLoss, type Range } from "./reports";

const API = "https://api.telegram.org";

export async function tgApi<T = unknown>(token: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`);
  return data.result;
}

export async function connectBot(tx: Tx, companyId: string, token: string) {
  const me = await tgApi<{ username: string }>(token, "getMe");
  const secret = randomToken(24);
  const [existing] = await tx.select().from(schema.telegramBots).where(eq(schema.telegramBots.companyId, companyId));
  const values = { botUsername: me.username, tokenEnc: encrypt(token), webhookSecret: secret, isActive: true };
  const [bot] = existing
    ? await tx.update(schema.telegramBots).set(values).where(eq(schema.telegramBots.id, existing.id)).returning()
    : await tx.insert(schema.telegramBots).values({ companyId, ...values }).returning();
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  await tgApi(token, "setWebhook", {
    url: `${appUrl}/api/telegram/${bot!.id}`,
    secret_token: secret,
    allowed_updates: ["message"],
  });
  await tgApi(token, "setMyCommands", {
    commands: [
      { command: "hisobot", description: "Hisobot / Отчёт / Report" },
      { command: "balans", description: "Kassa va bank / Баланс / Balance" },
      { command: "qoldiq", description: "Ombor qoldig'i / Остатки / Stock" },
      { command: "help", description: "Yordam / Помощь / Help" },
    ],
  });
  return bot!;
}

export async function disconnectBot(tx: Tx, companyId: string) {
  const [bot] = await tx.select().from(schema.telegramBots).where(eq(schema.telegramBots.companyId, companyId));
  if (!bot) return;
  try {
    await tgApi(decrypt(bot.tokenEnc), "deleteWebhook");
  } catch (e) {
    console.error("[telegram.disconnect]", e);
  }
  await tx.delete(schema.telegramBots).where(eq(schema.telegramBots.id, bot.id));
}

export async function createLinkCode(tx: Tx, companyId: string, userId: string) {
  const code = randomToken(6).replace(/[-_]/g, "x").slice(0, 8).toUpperCase();
  await tx
    .insert(schema.telegramLinks)
    .values({ companyId, userId, linkCode: code })
    .onConflictDoUpdate({ target: [schema.telegramLinks.companyId, schema.telegramLinks.userId], set: { linkCode: code } });
  return code;
}

const send = (token: string, chatId: string, text: string) =>
  tgApi(token, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Minimal Markdown → Telegram HTML (headings & bold). */
const mdToHtml = (md: string) =>
  esc(md)
    .replace(/^#{1,6}\s*(.+)$/gm, "<b>$1</b>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

type Update = { message?: { chat: { id: number }; text?: string; from?: { language_code?: string } } };

export async function handleUpdate(botId: string, secretHeader: string | null, update: Update) {
  const bot = await withSystem(async (tx) => (await tx.select().from(schema.telegramBots).where(eq(schema.telegramBots.id, botId)))[0]);
  if (!bot || !bot.isActive || !secretHeader || !safeEqual(secretHeader, bot.webhookSecret)) return { status: 401 };
  const msg = update.message;
  if (!msg?.text) return { status: 200 };
  const token = decrypt(bot.tokenEnc);
  const chatId = String(msg.chat.id);
  const text = msg.text.trim();

  // ── linking: /start CODE
  const start = text.match(/^\/start(?:\s+(\S+))?/);
  if (start?.[1]) {
    const linked = await withSystem(async (tx) => {
      const [link] = await tx
        .select()
        .from(schema.telegramLinks)
        .where(and(eq(schema.telegramLinks.companyId, bot.companyId), eq(schema.telegramLinks.linkCode, start[1]!.toUpperCase())));
      if (!link) return null;
      await tx
        .update(schema.telegramLinks)
        .set({ chatId: null })
        .where(and(eq(schema.telegramLinks.companyId, bot.companyId), eq(schema.telegramLinks.chatId, chatId)));
      await tx.update(schema.telegramLinks).set({ chatId, linkCode: null, linkedAt: new Date() }).where(eq(schema.telegramLinks.id, link.id));
      const [u] = await tx.select().from(schema.users).where(eq(schema.users.id, link.userId));
      return u;
    });
    await send(token, chatId, linked ? `✅ ${esc(linked.name)}, Telegram bog'landi / привязан / linked.\n\n${helpText(linked.locale)}` : "❌ Kod noto'g'ri / Неверный код / Invalid code");
    return { status: 200 };
  }

  const who = await withSystem(async (tx) => {
    const [row] = await tx
      .select({ user: schema.users, role: schema.memberships.role, company: schema.companies, sub: schema.subscriptions, plan: schema.plans })
      .from(schema.telegramLinks)
      .innerJoin(schema.users, eq(schema.users.id, schema.telegramLinks.userId))
      .innerJoin(schema.memberships, and(eq(schema.memberships.userId, schema.users.id), eq(schema.memberships.companyId, schema.telegramLinks.companyId)))
      .innerJoin(schema.companies, eq(schema.companies.id, schema.telegramLinks.companyId))
      .innerJoin(schema.subscriptions, eq(schema.subscriptions.companyId, schema.companies.id))
      .innerJoin(schema.plans, eq(schema.plans.id, schema.subscriptions.planId))
      .where(and(eq(schema.telegramLinks.companyId, bot.companyId), eq(schema.telegramLinks.chatId, chatId)));
    return row;
  });
  if (!who) {
    await send(token, chatId, "🔒 Avval ilovada Telegramni bog'lang: Sozlamalar → Telegram.\nСначала привяжите Telegram в приложении.\nLink your account in the app first.");
    return { status: 200 };
  }
  const locale: Locale = isLocale(who.user.locale) ? who.user.locale : "uz";
  const t = getDict(locale);
  const perms = ROLE_PERMISSIONS[who.role as Role];
  const can = (p: Permission) => perms.has(p);
  const deny = () => send(token, chatId, `⛔ ${t.errors.forbidden}`);

  if (/^\/(help|start)/.test(text)) {
    await send(token, chatId, helpText(locale));
    return { status: 200 };
  }

  const ctx = { companyId: who.company.id, userId: who.user.id, baseCurrency: who.company.baseCurrency };
  const today = todayISO(who.company.timezone);
  try {
    const cmd = await parseCommand(text);
    if (cmd.intent === "add_transaction") {
      if (!can("transactions.create")) {
        await deny();
        return { status: 200 };
      }
      if (subscriptionState(who.sub).readOnly) {
        await send(token, chatId, `⛔ ${t.errors.readOnly}`);
        return { status: 200 };
      }
      const created = await withTenant(ctx.companyId, async (tx) => {
        const currency = cmd.currency ?? ctx.baseCurrency;
        const accounts = await tx
          .select()
          .from(schema.accounts)
          .where(and(eq(schema.accounts.companyId, ctx.companyId), eq(schema.accounts.currency, currency), eq(schema.accounts.isArchived, false)))
          .orderBy(asc(schema.accounts.createdAt));
        const acc = accounts.find((a) => a.type === (cmd.account === "bank" ? "bank" : "cash")) ?? accounts[0];
        if (!acc) throw new AppError("errors.notFound", currency);
        const row = await createTransaction(tx, ctx, {
          type: cmd.type,
          date: today,
          accountId: acc.id,
          amount: cmd.amount,
          description: cmd.description || null,
          source: "telegram",
        });
        const cat = row.categoryId
          ? (await tx.select({ name: schema.categories.name }).from(schema.categories).where(eq(schema.categories.id, row.categoryId)))[0]?.name
          : null;
        await tx.insert(schema.auditLogs).values({ companyId: ctx.companyId, userId: ctx.userId, action: "create", entity: "transaction", entityId: row.id, data: { via: "telegram", text } });
        return { row, acc, cat };
      });
      const sign = cmd.type === "income" ? "🟢 +" : "🔴 −";
      await send(
        token,
        chatId,
        `${sign}${esc(formatMoney(created.row.amount, created.row.currency, locale))}\n🏦 ${esc(created.acc.name)}\n🏷 ${esc(created.cat ?? t.reports.uncategorized)}\n📝 ${esc(created.row.description ?? "")}`,
      );
    } else if (cmd.intent === "report") {
      if (!can("reports.view")) {
        await deny();
        return { status: 200 };
      }
      const range: Range =
        cmd.period === "today"
          ? { from: today, to: today }
          : cmd.period === "week"
            ? { from: addDaysISO(today, -6), to: today }
            : cmd.period === "year"
              ? { from: today.slice(0, 4) + "-01-01", to: today }
              : { from: startOfMonthISO(today), to: today };
      await send(token, chatId, await reportText(ctx.companyId, ctx.baseCurrency, who.company.name, range, locale));
    } else if (cmd.intent === "balance") {
      if (!can("finance.view")) {
        await deny();
        return { status: 200 };
      }
      const pos = await withTenant(ctx.companyId, (tx) => moneyPosition(tx, ctx.companyId, ctx.baseCurrency, today));
      const lines = pos.accounts.map((a) => `• ${esc(a.name)}: <b>${esc(formatMoney(a.balance, a.currency, locale))}</b>`);
      await send(token, chatId, `💰 <b>${t.common.balance}</b>\n${lines.join("\n")}\n\n${t.dashboard.cashBalance}: ${esc(formatMoney(pos.cash, ctx.baseCurrency, locale))}\n${t.dashboard.bankBalance}: ${esc(formatMoney(pos.bank, ctx.baseCurrency, locale))}`);
    } else if (cmd.intent === "stock") {
      if (!can("inventory.view")) {
        await deny();
        return { status: 200 };
      }
      const rows = await withTenant(ctx.companyId, (tx) =>
        tx
          .select()
          .from(schema.products)
          .where(and(eq(schema.products.companyId, ctx.companyId), eq(schema.products.isArchived, false), cmd.query ? ilike(schema.products.name, `%${cmd.query}%`) : undefined))
          .orderBy(asc(schema.products.name))
          .limit(30),
      );
      const lines = rows.map((p) => `${Number(p.quantity) <= Number(p.minStock) && Number(p.minStock) > 0 ? "⚠️" : "•"} ${esc(p.name)}: <b>${formatNumber(p.quantity, locale)}</b> ${esc(p.unit)}`);
      await send(token, chatId, `📦 <b>${t.inventory.stock}</b>\n${lines.join("\n") || t.common.noData}`);
    } else {
      if (!can("ai.use") || !who.plan.limits.ai) {
        await deny();
        return { status: 200 };
      }
      const answer = await withTenant(ctx.companyId, (tx) =>
        analyzeBusiness(tx, { ...ctx, companyName: who.company.name }, { from: startOfMonthISO(today), to: today }, locale, cmd.text),
      );
      await send(token, chatId, mdToHtml(answer).slice(0, 4000));
    }
  } catch (e) {
    const message = e instanceof AppError ? translate(t, e.key) + (e.detail ? `: ${e.detail}` : "") : t.errors.generic;
    if (!(e instanceof AppError)) console.error("[telegram]", e);
    await send(token, chatId, `⚠️ ${esc(message)}`);
  }
  return { status: 200 };
}

function helpText(locale: string) {
  const l = isLocale(locale) ? locale : "uz";
  return {
    uz: "🤖 <b>Buyruqlar</b>\n• <code>chiqim 150000 taksi</code> — xarajat\n• <code>kirim 2.5mln xizmat</code> — kirim\n• <code>chiqim 100$ reklama</code> — valyutada\n• /hisobot, /hisobot hafta, /hisobot yil\n• /balans — kassa va bank\n• /qoldiq [nomi] — ombor\n• Istalgan savol — AI javob beradi",
    ru: "🤖 <b>Команды</b>\n• <code>расход 150000 такси</code> — расход\n• <code>приход 2.5млн услуги</code> — приход\n• <code>расход 100$ реклама</code> — в валюте\n• /hisobot, /hisobot неделя, /hisobot год\n• /balans — касса и банк\n• /qoldiq [название] — склад\n• Любой вопрос — ответит AI",
    en: "🤖 <b>Commands</b>\n• <code>expense 150000 taxi</code>\n• <code>income 2.5mln services</code>\n• <code>expense 100$ ads</code> — foreign currency\n• /hisobot, /hisobot week, /hisobot year — report\n• /balans — cash & bank\n• /qoldiq [name] — stock\n• Any question — answered by AI",
  }[l];
}

async function reportText(companyId: string, base: string, companyName: string, r: Range, locale: Locale) {
  const t = getDict(locale);
  const p = await withTenant(companyId, (tx) => profitAndLoss(tx, companyId, r));
  const m = (v: number) => esc(formatMoney(v, base, locale));
  const top = p.expenseByCat.slice(0, 5).map((c) => `  • ${esc(c.name ?? t.reports.uncategorized)}: ${m(c.total)}`);
  return [
    `📊 <b>${esc(companyName)}</b>`,
    `🗓 ${r.from === r.to ? r.from : `${r.from} — ${r.to}`}`,
    "",
    `🟢 ${t.dashboard.revenue}: <b>${m(p.revenue)}</b>`,
    `🔴 ${t.dashboard.expenses}: <b>${m(p.expenses)}</b>`,
    `💎 ${t.dashboard.netProfit}: <b>${m(p.netProfit)}</b>`,
    `🛒 ${t.dashboard.salesCount}: ${p.salesCount}`,
    ...(top.length ? ["", `<b>${t.dashboard.expenseStructure}</b>`, ...top] : []),
  ].join("\n");
}

/** Push a message to every linked user of a company who holds `permission`. */
export async function notifyCompany(companyId: string, text: string, permission: Permission) {
  const targets = await withSystem(async (tx) => {
    const [bot] = await tx.select().from(schema.telegramBots).where(and(eq(schema.telegramBots.companyId, companyId), eq(schema.telegramBots.isActive, true)));
    if (!bot) return null;
    const links = await tx
      .select({ chatId: schema.telegramLinks.chatId, role: schema.memberships.role })
      .from(schema.telegramLinks)
      .innerJoin(schema.memberships, and(eq(schema.memberships.userId, schema.telegramLinks.userId), eq(schema.memberships.companyId, companyId)))
      .where(and(eq(schema.telegramLinks.companyId, companyId), isNotNull(schema.telegramLinks.chatId)));
    return { token: decrypt(bot.tokenEnc), chats: links.filter((l) => ROLE_PERMISSIONS[l.role as Role].has(permission)).map((l) => l.chatId!) };
  });
  if (!targets) return 0;
  let sent = 0;
  for (const chat of targets.chats) {
    try {
      await send(targets.token, chat, text);
      sent++;
    } catch (e) {
      console.error("[telegram.notify]", e);
    }
  }
  return sent;
}

/** Cron: daily summary (and the previous month's summary on the 1st). */
export async function sendScheduledReports() {
  const rows = await withSystem((tx) =>
    tx
      .select({ bot: schema.telegramBots, company: schema.companies, sub: schema.subscriptions })
      .from(schema.telegramBots)
      .innerJoin(schema.companies, eq(schema.companies.id, schema.telegramBots.companyId))
      .innerJoin(schema.subscriptions, eq(schema.subscriptions.companyId, schema.companies.id))
      .where(and(eq(schema.telegramBots.isActive, true), eq(schema.telegramBots.dailyReport, true), eq(schema.companies.isActive, true))),
  );
  let sent = 0;
  for (const { bot, company, sub } of rows) {
    if (subscriptionState(sub).readOnly) continue;
    const today = todayISO(company.timezone);
    const links = await withSystem((tx) =>
      tx
        .select({ chatId: schema.telegramLinks.chatId, role: schema.memberships.role, locale: schema.users.locale })
        .from(schema.telegramLinks)
        .innerJoin(schema.users, eq(schema.users.id, schema.telegramLinks.userId))
        .innerJoin(schema.memberships, and(eq(schema.memberships.userId, schema.users.id), eq(schema.memberships.companyId, company.id)))
        .where(and(eq(schema.telegramLinks.companyId, company.id), sql`${schema.telegramLinks.chatId} is not null`)),
    );
    const token = decrypt(bot.tokenEnc);
    for (const l of links) {
      if (!ROLE_PERMISSIONS[l.role as Role].has("reports.view")) continue;
      const locale: Locale = isLocale(l.locale) ? l.locale : "uz";
      try {
        await send(token, l.chatId!, await reportText(company.id, company.baseCurrency, company.name, { from: today, to: today }, locale));
        if (today.endsWith("-01")) {
          const prev = addDaysISO(today, -1);
          await send(token, l.chatId!, await reportText(company.id, company.baseCurrency, company.name, { from: startOfMonthISO(prev), to: endOfMonthISO(prev) }, locale));
        }
        sent++;
      } catch (e) {
        console.error("[telegram.report]", e);
      }
    }
  }
  return sent;
}
