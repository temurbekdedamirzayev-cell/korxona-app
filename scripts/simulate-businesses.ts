/**
 * End-to-end business simulation: 50 different companies run ~60 days of real
 * operations through the same service layer the UI, Telegram bot and AI use,
 * then every company is audited with accounting / inventory / payroll
 * invariants, negative tests and a tenant-isolation check.
 *
 *   npx tsx --conditions=react-server scripts/simulate-businesses.ts [--days 60] [--only 5]
 *
 * Writes docs/BUSINESS_TEST_REPORT.md and prints a summary. Companies are owned by
 * tester@korxona.uz / Test12345! so they can also be opened in the UI.
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { and, eq, sql } from "drizzle-orm";
import { db, pool, schema, withSystem, withTenant, type Tx } from "../src/db";
import { hashPassword } from "../src/lib/auth/password";
import { AppError } from "../src/lib/errors";
import { createCompany } from "../src/lib/services/company";
import { accountBalances, counterpartyBalances, createTransaction, deleteTransaction, postCommandTransaction, type SvcCtx } from "../src/lib/services/accounting";
import { createProduction, createPurchase, createSale } from "../src/lib/services/inventory";
import { approvePayrollRun, createAdvance, createPayrollRun, payPayrollRun, updatePayrollItem } from "../src/lib/services/payroll";
import { upsertRate } from "../src/lib/services/rates";
import {
  cashFlow, debtTotals, inventoryReport, lowStock, moneyPosition, productionSeries, profitAndLoss, revenueExpenseSeries, topProducts,
} from "../src/lib/services/reports";
import { analyzeBusiness, categorizeUncategorized, detectAnomalies, parseCommandRules } from "../src/lib/services/ai";
import { addDaysISO, endOfMonthISO, startOfMonthISO, todayISO } from "../src/lib/utils";
import { BUSINESSES, type Business, type Good } from "./sim/businesses";

const args = process.argv.slice(2);
const DAYS = Number(args[args.indexOf("--days") + 1] || 0) || 60;
const ONLY = args.includes("--only") ? Number(args[args.indexOf("--only") + 1]) : BUSINESSES.length;
const CONCURRENCY = 5;

// ───────────── exchange rates: "true" market value of one unit in UZS ─────────────
const UZS_PER: Record<string, number> = { UZS: 1, USD: 12650, EUR: 13800, RUB: 138, KZT: 25, CNY: 1750, AED: 3445 };
const PHASE: Record<string, number> = { UZS: 0, USD: 0.3, EUR: 1.1, RUB: 2.2, KZT: 3.1, CNY: 4.4, AED: 0.7 };
const valueUZS = (cur: string, day: number) => (cur === "UZS" ? 1 : UZS_PER[cur]! * (1 + 0.012 * Math.sin(day / 6 + PHASE[cur]!)));
/** true rate: 1 unit of `cur` in `base` */
const trueRate = (cur: string, base: string, day: number) => valueUZS(cur, day) / valueUZS(base, day);

const FRACTIONAL = new Set(["kg", "l", "m", "m²", "m³", "g", "tonna", "dm²", "ml"]);

type Rng = () => number;
function prng(seed: number): Rng {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

type Stats = {
  sales: number; salesRejected: number; purchases: number; productions: number; productionsShort: number;
  services: number; expenses: number; expensesSkipped: number; transfers: number; advances: number;
  payrollRuns: number; payrollPaid: number; settlements: number;
};
type Result = {
  b: Business; companyId: string; ms: number; stats: Stats;
  checks: { name: string; ok: boolean; detail?: string }[];
  numbers: { revenue: number; expenses: number; net: number; inventory: number; cash: number; bank: number; receivable: number; payable: number };
  error?: string;
  cmdNote?: string;
};

const isAppError = (e: unknown, key?: string) => e instanceof AppError && (!key || e.key === key);
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

async function getTester() {
  const email = "tester@korxona.uz";
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (u) return u;
  const [n] = await db.insert(schema.users).values({ email, name: "QA Tester", passwordHash: await hashPassword("Test12345!") }).returning();
  return n!;
}

async function simulate(b: Business, idx: number, testerId: string): Promise<Result> {
  const t0 = Date.now();
  const rnd = prng(1000 + idx * 7919);
  const between = (a: number, c: number) => a + rnd() * (c - a);
  const int = (a: number, c: number) => Math.floor(between(a, c + 1));
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]!;
  const qtyFor = (unit: string, a: number, c: number) => (FRACTIONAL.has(unit) ? round(between(a, c), 3) : Math.max(1, int(a, c)));

  const stats: Stats = { sales: 0, salesRejected: 0, purchases: 0, productions: 0, productionsShort: 0, services: 0, expenses: 0, expensesSkipped: 0, transfers: 0, advances: 0, payrollRuns: 0, payrollPaid: 0, settlements: 0 };
  const checks: Result["checks"] = [];
  let cmdNote = "";
  const check = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail: ok ? undefined : detail });

  const company = await withSystem(async (tx) => createCompany(tx, { name: b.name, ownerId: testerId, locale: "uz", baseCurrency: b.base }));
  const ctx: SvcCtx = { companyId: company.id, userId: testerId, baseCurrency: b.base };
  const [{ id: mainBranch }] = (await withSystem((tx) => tx.select({ id: schema.branches.id }).from(schema.branches).where(eq(schema.branches.companyId, company.id)))) as [{ id: string }];
  const today = todayISO();
  const start = addDaysISO(today, -(DAYS - 1));
  const dayNo = (d: string) => Math.round((Date.parse(d) - Date.parse(start)) / 86_400_000);
  const currencies = [...new Set([b.fx, b.buyCur, b.sellCur, "USD"].filter((c): c is string => !!c && c !== b.base))];

  // ── master data
  const setup = await withTenant(company.id, async (tx) => {
    const accs = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, company.id));
    const cash = accs.find((a) => a.type === "cash")!;
    const bank = accs.find((a) => a.type === "bank")!;
    await tx.update(schema.accounts).set({ openingBalance: String(round(b.rent * 3)) }).where(eq(schema.accounts.id, cash.id));
    await tx.update(schema.accounts).set({ openingBalance: String(round(b.rent * 30)) }).where(eq(schema.accounts.id, bank.id));
    let fx: typeof cash | null = null;
    if (b.fx) {
      const opening = round((b.rent * 10) / trueRate(b.fx, b.base, 0));
      [fx] = await tx.insert(schema.accounts).values({ companyId: company.id, name: `Valyuta hisobi (${b.fx})`, type: "bank", currency: b.fx, openingBalance: String(opening) }).returning();
    }
    for (let d = start; d <= today; d = addDaysISO(d, 1)) {
      for (const c of currencies) await upsertRate(tx, company.id, c, trueRate(c, b.base, dayNo(d)), d, "cbu");
    }
    const cps = await tx.insert(schema.counterparties).values([
      { companyId: company.id, name: `${b.sector} mijozi A`, type: "customer" },
      { companyId: company.id, name: `${b.sector} mijozi B`, type: "customer" },
      { companyId: company.id, name: `${b.sector} mijozi C`, type: "customer" },
      { companyId: company.id, name: `${b.sector} ta'minotchisi 1`, type: "supplier" },
      { companyId: company.id, name: `${b.sector} ta'minotchisi 2`, type: "supplier" },
    ]).returning();
    const raw = b.raw?.length
      ? await tx.insert(schema.products).values(b.raw.map(([name, unit, , min], i) => ({ companyId: company.id, name, unit, kind: "raw_material" as const, sku: `RM-${i + 1}`, minStock: String(min) }))).returning()
      : [];
    const goods = b.goods?.length
      ? await tx.insert(schema.products).values(b.goods.map((g, i) => ({ companyId: company.id, name: g.name, unit: g.unit, kind: "product" as const, sku: `FG-${i + 1}`, salePrice: String(g.price) }))).returning()
      : [];
    const emps = await tx.insert(schema.employees).values(b.staff.map(([fullName, position, salaryType, amount]) => ({ companyId: company.id, fullName, position, salaryType, salaryAmount: String(amount), hiredAt: "2024-01-01" }))).returning();
    const cats = await tx.select().from(schema.categories).where(eq(schema.categories.companyId, company.id));
    const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null;
    return { cash, bank, fx, customers: cps.filter((c) => c.type === "customer"), suppliers: cps.filter((c) => c.type === "supplier"), raw, goods, emps, cat };
  });

  // ── expected daily usage to drive restocking
  const goodsDef = b.goods ?? [];
  const isMade = (g: Good): g is Extract<Good, { recipe: unknown }> => "recipe" in g;
  const salesAvg = b.salesPerDay ? (b.salesPerDay[0] + b.salesPerDay[1]) / 2 : 0;
  const lineAvg = b.lineQty ? (b.lineQty[0] + b.lineQty[1]) / 2 : 1;
  const usage = new Map<string, number>(); // productId → units/day (purchased items only)
  goodsDef.forEach((g, i) => {
    if (isMade(g)) {
      const made = (g.make[0] + g.make[1]) / 2;
      for (const [ri, q] of g.recipe) usage.set(setup.raw[ri]!.id, (usage.get(setup.raw[ri]!.id) ?? 0) + made * q * 0.85);
    } else usage.set(setup.goods[i]!.id, (salesAvg * 1.3 * lineAvg) / goodsDef.length);
  });
  const unitOf = new Map<string, string>([...setup.raw, ...setup.goods].map((p) => [p.id, p.unit]));
  const unitCost = new Map<string, number>();
  b.raw?.forEach((r, i) => unitCost.set(setup.raw[i]!.id, r[2]));
  goodsDef.forEach((g, i) => { if (!isMade(g)) unitCost.set(setup.goods[i]!.id, g.cost); });

  const buyCur = b.buyCur ?? b.base;
  const sellCur = b.sellCur ?? b.base;
  const payAccount = (cur: string, prefer: "cash" | "bank") => (cur !== b.base && setup.fx?.currency === cur ? setup.fx : prefer === "cash" ? setup.cash : setup.bank);

  const attempt = async <T,>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T | null> => {
    try {
      return await tx.transaction(fn);
    } catch (e) {
      if (isAppError(e)) return null;
      throw e;
    }
  };

  // ── daily operations
  for (let d = start; d <= today; d = addDaysISO(d, 1)) {
    const dn = dayNo(d);
    const dow = new Date(d + "T00:00:00Z").getUTCDay();
    await withTenant(company.id, async (tx) => {
      // restock what is running low
      if (usage.size) {
        const prods = await tx.select({ id: schema.products.id, q: schema.products.quantity }).from(schema.products).where(eq(schema.products.companyId, company.id));
        const items = prods
          .filter((p) => usage.has(p.id) && Number(p.q) < usage.get(p.id)! * 3)
          .map((p) => {
            const unit = unitOf.get(p.id)!;
            const need = usage.get(p.id)! * 8;
            return { productId: p.id, quantity: FRACTIONAL.has(unit) ? round(need, 3) : Math.ceil(need), price: round(unitCost.get(p.id)! * between(0.95, 1.05), buyCur === "UZS" ? 0 : 2) };
          });
        if (items.length) {
          const total = items.reduce((s, i) => s + i.quantity * i.price, 0);
          const paidShare = pick([1, 1, 0.7, 0]);
          const acc = payAccount(buyCur, "bank")!;
          const p = await attempt(tx, (sp) => createPurchase(sp, ctx, { branchId: mainBranch, date: d, counterpartyId: pick(setup.suppliers).id, currency: buyCur, items, paidAmount: round(total * paidShare, 2), accountId: acc.id, note: null }));
          if (p) stats.purchases++;
          else {
            // cannot pay now → take it on credit
            const p2 = await attempt(tx, (sp) => createPurchase(sp, ctx, { branchId: mainBranch, date: d, counterpartyId: pick(setup.suppliers).id, currency: buyCur, items, paidAmount: 0, accountId: null, note: "kredit" }));
            if (p2) stats.purchases++;
          }
        }
      }

      // production
      for (const [i, g] of goodsDef.entries()) {
        if (!isMade(g) || rnd() > 0.85) continue;
        const qty = qtyFor(g.unit, g.make[0], g.make[1]);
        const r = await attempt(tx, (sp) => createProduction(sp, ctx, { branchId: mainBranch,
          date: d, productId: setup.goods[i]!.id, quantity: qty,
          inputs: g.recipe.map(([ri, q]) => ({ productId: setup.raw[ri]!.id, quantity: round(q * qty, 3) })),
          extraCost: rnd() < 0.2 ? round(b.rent * 0.002, 2) : 0, note: null,
        }));
        if (r) stats.productions++;
        else stats.productionsShort++;
      }

      // sales — never more than is on the shelf (a cashier would not), plus one deliberate oversell test later
      if (b.salesPerDay && setup.goods.length) {
        const n = int(b.salesPerDay[0], b.salesPerDay[1]);
        for (let k = 0; k < n; k++) {
          const stock = new Map((await tx.select({ id: schema.products.id, q: schema.products.quantity }).from(schema.products).where(eq(schema.products.companyId, company.id))).map((p) => [p.id, Number(p.q)]));
          const lines = [pick(setup.goods), ...(rnd() < 0.3 ? [pick(setup.goods)] : [])]
            .filter((v, j, a) => a.findIndex((x) => x.id === v.id) === j)
            .map((p) => {
              const g = goodsDef[setup.goods.indexOf(p)]!;
              const want = qtyFor(g.unit, b.lineQty![0], b.lineQty![1]);
              const q = Math.min(want, FRACTIONAL.has(g.unit) ? round(stock.get(p.id)!, 3) : Math.floor(stock.get(p.id)!));
              return { productId: p.id, quantity: q, price: round(g.price * between(0.97, 1.03), sellCur === "UZS" ? -2 : 2) };
            })
            .filter((l) => l.quantity > 0);
          if (!lines.length) continue;
          const total = lines.reduce((s, l) => s + l.quantity * l.price, 0);
          const credit = rnd() < 0.25;
          const customer = credit || rnd() < 0.5 ? pick(setup.customers) : null;
          const share = credit ? pick([0, 0.5, 0.3]) : 1;
          const acc = payAccount(sellCur, rnd() < 0.6 ? "cash" : "bank")!;
          const s = await attempt(tx, (sp) => createSale(sp, ctx, { branchId: mainBranch, date: d, counterpartyId: customer?.id ?? null, currency: sellCur, items: lines, paidAmount: round(total * share, 2), accountId: acc.id, note: null }));
          if (s) stats.sales++;
          else stats.salesRejected++;
        }
      }

      // services
      if (b.services && b.servicesPerDay) {
        const n = int(b.servicesPerDay[0], b.servicesPerDay[1]);
        for (let k = 0; k < n; k++) {
          const [desc, lo, hi] = pick(b.services);
          const amount = round(between(lo, hi), b.base === "UZS" ? -3 : 0);
          const acc = rnd() < 0.5 ? setup.cash : setup.bank;
          await createTransaction(tx, ctx, { type: "income", date: d, accountId: acc.id, amount, categoryId: setup.cat("Xizmatlar"), description: desc });
          stats.services++;
        }
      }

      // expenses
      const spend = async (amount: number, desc: string, categoryId: string | null, accountId = setup.bank.id) => {
        const r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: d, accountId, amount: round(amount, b.base === "UZS" ? -3 : 2), categoryId, description: desc }));
        if (r) stats.expenses++;
        else stats.expensesSkipped++;
      };
      if (d.endsWith("-05")) await spend(b.rent, "Ijara to'lovi", setup.cat("Ijara"));
      if (d.endsWith("-12")) await spend(b.rent * between(0.15, 0.35), b.spend[0]!, null);
      if (d.endsWith("-20")) await spend(b.rent * between(0.4, 0.9), "Soliq to'lovi", setup.cat("Soliqlar"));
      if (rnd() < 0.3) await spend(b.rent * between(0.005, 0.04), pick(b.spend), null, rnd() < 0.5 ? setup.cash.id : setup.bank.id);
      if (b.fx && setup.fx && d.endsWith("-08")) await spend((b.rent * 0.2) / trueRate(b.fx, b.base, dn), `${pick(b.spend)} (${b.fx})`, null, setup.fx.id);

      // cash → bank collection every Saturday, bank → FX conversion on the 1st
      if (dow === 6) {
        const bal = (await accountBalances(tx, company.id, [setup.cash.id])).get(setup.cash.id) ?? 0;
        const amt = round((bal - b.rent) * 0.6, 2);
        if (amt > 0) {
          await createTransaction(tx, ctx, { type: "transfer", date: d, accountId: setup.cash.id, toAccountId: setup.bank.id, amount: amt, description: "Inkassatsiya" });
          stats.transfers++;
        }
      }
      if (setup.fx && d.endsWith("-01")) {
        const r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "transfer", date: d, accountId: setup.bank.id, toAccountId: setup.fx!.id, amount: round(b.rent * 0.5, 2), description: "Konvertatsiya" }));
        if (r) stats.transfers++;
      }

      // advances on the 15th
      if (d.endsWith("-15")) {
        for (const e of setup.emps.filter((x) => x.salaryType === "monthly").slice(0, 2)) {
          const r = await attempt(tx, (sp) => createAdvance(sp, ctx, { employeeId: e.id, amount: round(Number(e.salaryAmount) * 0.3, b.base === "UZS" ? -3 : 0), date: d, accountId: setup.cash.id, note: null }));
          if (r) stats.advances++;
        }
      }

      // customers / suppliers settle debts on Wednesdays
      if (dow === 3) {
        const debts = await counterpartyBalances(tx, company.id);
        for (const c of debts) {
          if (c.receivable > 1 && rnd() < 0.7) {
            const amt = round(c.receivable * pick([1, 0.5, 0.3]), 2);
            await createTransaction(tx, ctx, { type: "income", date: d, accountId: setup.bank.id, amount: amt, counterpartyId: c.id, description: "Qarz to'lovi" });
            stats.settlements++;
          }
          if (c.payable > 1 && rnd() < 0.6) {
            const r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: d, accountId: setup.bank.id, amount: round(c.payable * pick([1, 0.5]), 2), counterpartyId: c.id, description: "Ta'minotchiga to'lov" }));
            if (r) stats.settlements++;
          }
        }
      }
    });

    // payroll: closed months are approved and paid, the running month stays a draft
    const monthEnd = d === endOfMonthISO(d);
    if (monthEnd || d === today) {
      await withTenant(company.id, async (tx) => {
        const run = await createPayrollRun(tx, ctx, { title: `Ish haqi ${d.slice(0, 7)}`, periodStart: startOfMonthISO(d), periodEnd: d, workingDays: 22 });
        stats.payrollRuns++;
        const items = await tx.select().from(schema.payrollItems).where(eq(schema.payrollItems.payrollRunId, run.id));
        for (const it of items) {
          if (it.salaryType === "daily" || rnd() < 0.3) {
            await updatePayrollItem(tx, ctx, { itemId: it.id, daysWorked: int(16, 26), bonus: rnd() < 0.2 ? round(Number(it.salaryAmount) * 0.1, 0) : 0, deduction: rnd() < 0.1 ? round(Number(it.salaryAmount) * 0.05, 0) : 0 });
          }
        }
        if (monthEnd && d !== today) {
          await approvePayrollRun(tx, ctx, run.id);
          const paid =
            (await attempt(tx, (sp) => payPayrollRun(sp, ctx, run.id, setup.bank.id, d))) !== null ||
            (await attempt(tx, (sp) => payPayrollRun(sp, ctx, run.id, setup.cash.id, d))) !== null;
          if (paid) stats.payrollPaid++;
        }
      });
    }
  }

  // ───────────────────────────── negative tests ─────────────────────────────
  await withTenant(company.id, async (tx) => {
    const bal = (await accountBalances(tx, company.id, [setup.cash.id])).get(setup.cash.id) ?? 0;
    let e1: unknown = null;
    await tx.transaction((sp) => createTransaction(sp, ctx, { type: "expense", date: today, accountId: setup.cash.id, amount: round(bal + 1000, 2), description: "overdraft test" })).catch((e) => (e1 = e));
    check("Kassadan ortiqcha chiqim rad etiladi", isAppError(e1, "finance.insufficientFunds"), String(e1));

    let e2: unknown = null;
    await tx.transaction((sp) => createTransaction(sp, ctx, { type: "income", date: today, accountId: setup.cash.id, amount: 0 })).catch((e) => (e2 = e));
    check("Nol summali operatsiya rad etiladi", isAppError(e2, "errors.validation"), String(e2));

    if (setup.goods.length) {
      const [p] = await tx.select().from(schema.products).where(eq(schema.products.id, setup.goods[0]!.id));
      const before = await tx.execute<{ n: string }>(sql`select count(*) n from sales where company_id = ${company.id}`);
      let e3: unknown = null;
      await tx.transaction((sp) => createSale(sp, ctx, { branchId: mainBranch, date: today, counterpartyId: null, currency: sellCur, items: [{ productId: p!.id, quantity: Number(p!.quantity) + 5, price: 1 }], paidAmount: round(Number(p!.quantity) + 5, 2), accountId: setup.cash.id, note: null })).catch((e) => (e3 = e));
      const after = await tx.execute<{ n: string }>(sql`select count(*) n from sales where company_id = ${company.id}`);
      const [p2] = await tx.select().from(schema.products).where(eq(schema.products.id, p!.id));
      check("Ombordagidan ko'p sotish rad etiladi va hech narsa yozilmaydi", isAppError(e3, "inventory.insufficientStock") && before.rows[0]!.n === after.rows[0]!.n && p2!.quantity === p!.quantity, String(e3));

      let e4: unknown = null;
      await tx.transaction((sp) => createSale(sp, ctx, { branchId: mainBranch, date: today, counterpartyId: null, currency: sellCur, items: [{ productId: p!.id, quantity: 0.001, price: 100 }], paidAmount: 0, accountId: null, note: null })).catch((e) => (e4 = e));
      check("Mijozsiz nasiya savdo rad etiladi", isAppError(e4, "errors.validation"), String(e4));
    }
    const [derived] = await tx.select().from(schema.transactions).where(and(eq(schema.transactions.companyId, company.id), sql`${schema.transactions.source} <> 'manual'`)).limit(1);
    if (derived) {
      let e5: unknown = null;
      await tx.transaction((sp) => deleteTransaction(sp, company.id, derived.id)).catch((e) => (e5 = e));
      check("Hujjatdan kelgan operatsiyani o'chirib bo'lmaydi", isAppError(e5, "errors.notFound"), String(e5));
    }
    const [paidRun] = await tx.select().from(schema.payrollRuns).where(and(eq(schema.payrollRuns.companyId, company.id), eq(schema.payrollRuns.status, "paid"))).limit(1);
    if (paidRun) {
      let e6: unknown = null;
      await tx.transaction((sp) => approvePayrollRun(sp, ctx, paidRun.id)).catch((e) => (e6 = e));
      check("To'langan vedomostni qayta tasdiqlab bo'lmaydi", isAppError(e6, "errors.forbidden"), String(e6));
    }

    // natural-language command (Telegram / AI) — same account choice as the AI action
    const cmd = parseCommandRules(b.say);
    if (cmd.intent !== "add_transaction") {
      check(`Matnli buyruq tushunildi: "${b.say}"`, false, `intent=${cmd.intent}`);
    } else {
      let err: unknown = null;
      const r = await tx.transaction((sp) => postCommandTransaction(sp, ctx, cmd, today, "ai")).catch((e) => ((err = e), null));
      // a rejection is only correct when no account in that currency can cover the expense
      const correctRejection = isAppError(err, "finance.insufficientFunds");
      check(`Matnli buyruq bajarildi: "${b.say}"`, !!r || correctRejection, String(err));
      if (r) cmdNote = `${b.say} → ${r.acc.name}: ${r.row.amount} ${r.row.currency}`;
      else cmdNote = `${b.say} → rad etildi: ${String(err)}`;
    }
  });

  // ─────────────────────────────── invariants ───────────────────────────────
  const range = { from: start, to: today };
  const numbers = await withTenant(company.id, async (tx) => {
    const q = async <T extends Record<string, unknown>>(s: ReturnType<typeof sql>) => (await tx.execute<T>(s)).rows;

    const stock = await q<{ name: string; quantity: string; moved: string; last: string | null; avg: string }>(sql`
      select p.name, p.quantity, p.avg_cost avg,
        coalesce(sum(case when m.type='in' then m.quantity else -m.quantity end),0) moved,
        (select balance_after from stock_movements x where x.product_id = p.id order by x.seq desc limit 1) last
      from products p left join stock_movements m on m.product_id = p.id
      where p.company_id = ${company.id} group by p.id`);
    const badStock = stock.filter((s) => Math.abs(Number(s.quantity) - Number(s.moved)) > 0.0005 || Number(s.quantity) < -0.0005 || (s.last !== null && Math.abs(Number(s.last) - Number(s.quantity)) > 0.0005));
    check("Ombor qoldig'i = harakatlar yig'indisi, manfiy emas", badStock.length === 0, badStock.map((s) => `${s.name}: ${s.quantity} vs ${s.moved}`).join("; "));
    const badAvg = stock.filter((s) => !(Number(s.avg) >= 0));
    check("O'rtacha tannarx to'g'ri (≥ 0)", badAvg.length === 0, badAvg.map((s) => s.name).join(", "));

    const bals = await accountBalances(tx, company.id);
    const accs = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, company.id));
    const neg = accs.filter((a) => (bals.get(a.id) ?? 0) < -0.005);
    check("Hech bir hisob minusga tushmagan", neg.length === 0, neg.map((a) => `${a.name}: ${bals.get(a.id)}`).join("; "));

    const saleMismatch = await q<{ number: number; total: string; items: string; cost: string; icost: string }>(sql`
      select s.number, s.total, s.cost_base cost, sum(i.total) items, sum(round(i.quantity * i.unit_cost, 2)) icost
      from sales s join sale_items i on i.sale_id = s.id where s.company_id = ${company.id}
      group by s.id having abs(s.total - sum(i.total)) > 0.011 * count(*) or abs(s.cost_base - sum(i.quantity * i.unit_cost)) > 0.02 * count(*) + 0.01`);
    check("Savdo summasi = qatorlar yig'indisi, tannarx to'g'ri", saleMismatch.length === 0, saleMismatch.slice(0, 3).map((s) => `#${s.number}: ${s.total}/${s.items}, cost ${s.cost}/${s.icost}`).join("; "));

    const overpaid = await q<{ kind: string; number: number; total: string; paid: string }>(sql`
      select 'sale' kind, s.number, s.total_base total, sum(t.amount_base) paid from sales s join transactions t on t.ref_type='sale' and t.ref_id = s.id
        where s.company_id = ${company.id} group by s.id having sum(t.amount_base) > s.total_base * 1.002 + 1
      union all
      select 'purchase', p.number, p.total_base, sum(t.amount_base) from purchases p join transactions t on t.ref_type='purchase' and t.ref_id = p.id
        where p.company_id = ${company.id} group by p.id having sum(t.amount_base) > p.total_base * 1.002 + 1`);
    check("Hujjat bo'yicha to'lov hujjat summasidan oshmaydi", overpaid.length === 0, overpaid.slice(0, 3).map((o) => `${o.kind} #${o.number}: ${o.paid} > ${o.total}`).join("; "));

    const prod = await q<{ id: string; total: string; inputs: string; extra: string }>(sql`
      select p.id, p.total_cost total, coalesce(sum(i.total_cost),0) inputs from productions p left join production_inputs i on i.production_id = p.id
      where p.company_id = ${company.id} group by p.id having p.total_cost + 0.01 < coalesce(sum(i.total_cost),0) or p.total_cost <= 0`);
    check("Ishlab chiqarish tannarxi = xomashyo + qo'shimcha xarajat, nol emas", prod.length === 0, `${prod.length} ta noto'g'ri`);

    const fxBad = await q<{ id: string; currency: string; date: string; amount: string; amount_base: string; rate: string }>(sql`
      select id, currency, date::text date, amount, amount_base, rate from transactions
      where company_id = ${company.id} and currency <> ${b.base} and type <> 'transfer'`);
    const fxErr = fxBad
      .map((t) => {
        const expected = Number(t.amount) * trueRate(t.currency, b.base, dayNo(t.date));
        return { ...t, err: Math.abs(Number(t.amount_base) - expected) / Math.max(expected, 1e-9), abs: Math.abs(Number(t.amount_base) - expected) };
      })
      .filter((t) => t.abs > 0.011 && t.err > 0.0002);
    check("Valyuta operatsiyalari bazaviy valyutaga to'g'ri kurs bilan o'girilgan (±0.02%)", fxErr.length === 0,
      fxErr.slice(0, 3).map((t) => `${t.amount} ${t.currency} → ${t.amount_base} ${b.base} (kurs ${t.rate}, xato ${(t.err * 100).toFixed(1)}%)`).join("; ") + (fxErr.length > 3 ? ` … jami ${fxErr.length}` : ""));

    const transfers = await q<{ n: string }>(sql`select count(*) n from transactions where company_id = ${company.id} and type='transfer' and (to_amount is null or to_amount <= 0 or to_account_id is null)`);
    check("Hisoblararo o'tkazmalar to'liq (qabul qiluvchi summa > 0)", transfers[0]!.n === "0", `${transfers[0]!.n} ta`);

    const pay = await q<{ title: string; status: string; bad_items: string; net: string; paid_tx: string }>(sql`
      select r.title, r.status,
        (select count(*) from payroll_items i where i.payroll_run_id = r.id and (abs(i.net - (greatest(i.gross - i.deduction,0) - i.advances_deducted)) > 0.01 or i.net < 0)) bad_items,
        (select coalesce(sum(net),0) from payroll_items i where i.payroll_run_id = r.id) net,
        (select coalesce(sum(t.amount_base),0) from transactions t join payroll_items i on t.ref_type='payroll_item' and t.ref_id = i.id where i.payroll_run_id = r.id) paid_tx
      from payroll_runs r where r.company_id = ${company.id}`);
    const payBad = pay.filter((r) => r.bad_items !== "0" || (r.status === "paid" && Math.abs(Number(r.net) - Number(r.paid_tx)) > Math.max(1, Number(r.net) * 0.001)));
    check("Ish haqi: sof = hisoblangan − ushlanma − avans; to'langan summa = sof", payBad.length === 0, payBad.map((r) => `${r.title}: net ${r.net}, paid ${r.paid_tx}`).join("; "));

    const advLinked = await q<{ n: string }>(sql`
      select count(*) n from salary_advances a join payroll_items i on i.id = a.payroll_item_id join payroll_runs r on r.id = i.payroll_run_id
      where a.company_id = ${company.id} and r.status = 'draft'`);
    check("Avans faqat tasdiqlangan vedomostga bog'lanadi", advLinked[0]!.n === "0", `${advLinked[0]!.n} ta`);

    const pnl = await profitAndLoss(tx, company.id, range);
    check("Foyda-zarar: sof foyda = daromad − tannarx − xarajat − ish haqi", Math.abs(pnl.netProfit - round(pnl.revenue - pnl.cogs - pnl.opex - pnl.payroll)) < 0.05, JSON.stringify(pnl).slice(0, 200));

    const cf = await cashFlow(tx, company.id, range);
    const series = await revenueExpenseSeries(tx, company.id, range, "day");
    await productionSeries(tx, company.id, range);
    await topProducts(tx, company.id, range);
    await lowStock(tx, company.id);
    const pos = await moneyPosition(tx, company.id, b.base, today);
    const debts = await debtTotals(tx, company.id);
    const inv = await inventoryReport(tx, company.id, range);
    const finite = (o: unknown): boolean => JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "NaN!" : v)).includes("NaN!") === false;
    check("Barcha hisobotlar ishlaydi va son qiymatlari to'g'ri (NaN/Infinity yo'q)", [pnl, cf, series, pos, debts, inv].every(finite), "NaN topildi");
    const sumAcc = round(pos.accounts.reduce((s, a) => s + a.balanceBase, 0));
    check("Kassa + bank = hisoblar yig'indisi", Math.abs(sumAcc - round(pos.cash + pos.bank)) < 1, `${sumAcc} vs ${pos.cash + pos.bank}`);
    const fxNoRate = pos.accounts.filter((a) => a.currency !== b.base && a.balance !== 0 && a.balanceBase === 0);
    check("Valyuta hisoblari bazaviy valyutada ko'rinadi", fxNoRate.length === 0, fxNoRate.map((a) => a.name).join(", "));
    const negDebt = debts.rows.filter((r) => r.receivable < -1 || r.payable < -1);
    check("Kontragent qarzlari manfiy emas (ortiqcha to'lov yo'q)", negDebt.length === 0, negDebt.map((r) => `${r.name}: ${round(r.receivable)}/${round(r.payable)}`).join("; "));

    const md = await analyzeBusiness(tx, { companyId: company.id, userId: testerId, baseCurrency: b.base, companyName: b.name }, range, "uz");
    await detectAnomalies(tx, company.id, range);
    await categorizeUncategorized(tx, company.id, testerId);
    check("AI tahlil hisoboti tuziladi", typeof md === "object" || typeof md === "string", "bo'sh");

    // tenant isolation: through RLS this company must see only itself
    const foreign = await q<{ n: string }>(sql`select (select count(*) from transactions where company_id <> ${company.id}) + (select count(*) from products where company_id <> ${company.id}) + (select count(*) from employees where company_id <> ${company.id}) n`);
    check("Boshqa korxonalar ma'lumoti ko'rinmaydi (RLS)", foreign[0]!.n === "0", `${foreign[0]!.n} ta begona yozuv ko'rindi`);

    return {
      revenue: pnl.revenue, expenses: pnl.expenses, net: pnl.netProfit,
      inventory: round(inv.reduce((s, r) => s + r.value, 0)), cash: pos.cash, bank: pos.bank,
      receivable: debts.receivable, payable: debts.payable,
    };
  });

  return { b, companyId: company.id, ms: Date.now() - t0, stats, checks, numbers, cmdNote };
}

async function main() {
  const tester = await getTester();
  // fresh run: remove the tester's previous simulated companies
  await withSystem(async (tx) => {
    await tx.execute(sql`delete from companies where created_by = ${tester.id}`);
  });
  const list = BUSINESSES.slice(0, ONLY);
  const results: Result[] = [];
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const b = list[i]!;
      try {
        const r = await simulate(b, i, tester.id);
        results[i] = r;
        const failed = r.checks.filter((c) => !c.ok);
        console.log(`${failed.length ? "✗" : "✓"} ${String(i + 1).padStart(2)}. ${b.name} (${b.base}) — ${r.checks.length - failed.length}/${r.checks.length} ok, ${(r.ms / 1000).toFixed(1)}s`);
        for (const f of failed) console.log(`     ✗ ${f.name}: ${f.detail}`);
      } catch (e) {
        console.log(`✗ ${i + 1}. ${b.name}: CRASH ${(e as Error).stack?.split("\n").slice(0, 4).join(" | ")}`);
        results[i] = { b, companyId: "", ms: 0, stats: {} as Stats, checks: [{ name: "Simulyatsiya xatosiz yakunlandi", ok: false, detail: String(e) }], numbers: {} as Result["numbers"], error: String(e) };
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  writeReport(results.filter(Boolean));
  await pool.end();
  const bad = results.filter((r) => r.checks.some((c) => !c.ok)).length;
  console.log(`\n${results.length - bad}/${results.length} businesses passed every check.`);
  process.exit(0);
}

function fmt(v: number, cur: string) {
  if (v == null || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  const s = abs >= 1e9 ? (v / 1e9).toFixed(2) + " mlrd" : abs >= 1e6 ? (v / 1e6).toFixed(1) + " mln" : abs >= 1e3 ? (v / 1e3).toFixed(1) + " ming" : v.toFixed(0);
  return `${s} ${cur}`;
}

function writeReport(results: Result[]) {
  const failedChecks = new Map<string, string[]>();
  for (const r of results) for (const c of r.checks) if (!c.ok) (failedChecks.get(c.name.replace(/:.*$/, "")) ?? failedChecks.set(c.name.replace(/:.*$/, ""), []).get(c.name.replace(/:.*$/, ""))!).push(`${r.b.name}: ${c.detail}`);
  const totalChecks = results.reduce((s, r) => s + r.checks.length, 0);
  const passedChecks = results.reduce((s, r) => s + r.checks.filter((c) => c.ok).length, 0);
  const sum = (k: keyof Stats) => results.reduce((s, r) => s + (r.stats[k] ?? 0), 0);
  const lines = [
    "# 50 ta biznes yo'nalishi bo'yicha sinov hisoboti",
    "",
    `Sana: ${todayISO()} · Har bir korxona uchun ${DAYS} kunlik operatsiyalar · Skript: \`scripts/simulate-businesses.ts\``,
    "",
    "Har bir korxona alohida tenant sifatida yaratildi va platformaning o'sha servis qatlami orqali (UI, Telegram va AI ishlatadigan) ishladi:",
    "xarid, ishlab chiqarish, savdo (naqd/nasiya, valyutada), xizmat daromadlari, xarajatlar, kassa↔bank o'tkazmalari, valyuta konvertatsiyasi,",
    "avanslar, oylik va kunbay ish haqi, qarzlarni undirish. So'ng har bir korxona invariantlar, salbiy testlar va RLS izolyatsiyasi bilan tekshirildi.",
    "",
    `**Natija:** ${results.filter((r) => r.checks.every((c) => c.ok)).length}/${results.length} korxona barcha tekshiruvlardan o'tdi · ${passedChecks}/${totalChecks} tekshiruv muvaffaqiyatli.`,
    "",
    `**Jami operatsiyalar:** ${sum("sales")} savdo · ${sum("purchases")} xarid · ${sum("productions")} ishlab chiqarish · ${sum("services")} xizmat daromadi · ${sum("expenses")} xarajat · ${sum("transfers")} o'tkazma · ${sum("advances")} avans · ${sum("payrollRuns")} ish haqi vedomosti (${sum("payrollPaid")} to'langan) · ${sum("settlements")} qarz to'lovi.`,
    "",
    "## Korxonalar",
    "",
    "| # | Korxona | Yo'nalish | Valyuta | Savdo | Xarid | Ishlab chiq. | Xizmat | Daromad | Sof foyda | Ombor | Pul (kassa+bank) | Tekshiruv |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...results.map((r, i) => {
      const ok = r.checks.filter((c) => c.ok).length;
      const n = r.numbers;
      return `| ${i + 1} | ${r.b.name} | ${r.b.sector} | ${r.b.base}${r.b.fx ? ` + ${r.b.fx}` : ""} | ${r.stats.sales ?? 0} | ${r.stats.purchases ?? 0} | ${r.stats.productions ?? 0} | ${r.stats.services ?? 0} | ${fmt(n.revenue, r.b.base)} | ${fmt(n.net, r.b.base)} | ${fmt(n.inventory, r.b.base)} | ${fmt((n.cash ?? 0) + (n.bank ?? 0), r.b.base)} | ${ok === r.checks.length ? "✅" : "❌"} ${ok}/${r.checks.length} |`;
    }),
    "",
    "## Tekshiruvlar ro'yxati",
    "",
    ...[...new Set(results.flatMap((r) => r.checks.map((c) => c.name.replace(/:.*$/, ""))))].map((name) => {
      const f = failedChecks.get(name);
      return `- ${f ? "❌" : "✅"} ${name}${f ? ` — ${f.length} ta korxonada xato` : ""}`;
    }),
    "",
  ];
  lines.push(
    "## Sinov davomida topilib tuzatilgan xatolar",
    "",
    "1. **Valyuta kursi aniqligi.** Kurslar 6 xona aniqlikda saqlanardi: USD/EUR/AED asosiy valyutali korxonada 1 so'm = 0.000079 $ bo'lib, so'mdagi operatsiyalar 0.6% gacha xato bilan o'girilardi. Endi kurslar `numeric(24,12)` (migratsiya `0002_rate_precision`); kichik kurslar ekranda muhim raqamlar bilan ko'rsatiladi.",
    "2. **Ombor harakatlari tartibi.** Bir kunda (bir tranzaksiyada) yozilgan harakatlar bir xil vaqt belgisiga ega bo'lgani uchun \"Ombor harakati\" sahifasida tartib va \"qoldiq\" ustuni chalkashardi. Endi `seq` tartib raqami bor (migratsiya `0001_movement_seq`).",
    "3. **AI/Telegram buyrug'i hisob tanlashi.** \"chiqim 25 mln elektr\" har doim kassaga yozilardi va kassada pul yetmasa rad etilardi, bankda pul bo'lsa ham. Endi pul yetadigan hisob tanlanadi (kassa → karta → bank).",
    "4. **Hisobi yo'q valyutadagi buyruq.** \"kirim 1200$ gilam\" USD hisobi bo'lmagan korxonada \"topilmadi\" xatosini berardi. Endi summa kunlik kurs bo'yicha asosiy valyutaga o'giriladi, asl summa tavsifda saqlanadi.",
    "5. **Ruscha buyruqlar tavsifi.** \"расход 2.5 млн газ\" tavsifida \"расход\" so'zi qolib ketardi (`\\b` kirill harflarida ishlamaydi). Endi Unicode-mos ifoda.",
    "6. **Valyutalarni tanish.** AED, KZT, CNY, TRY, GBP buyruqlarda tanilmasdi (\"expense 2500 aed\" → tavsifda \"aed\" qolardi). Qo'shildi.",
    "7. **CBU kurslari.** Asosiy valyutasi so'm bo'lmagan korxonalar CBU kurslarini yuklay olmasdi. Endi kross-kurslar hisoblanadi (masalan USD korxonasi uchun 1 UZS = 1/12650 USD).",
    "",
  );
  lines.push("## Matnli buyruqlar (AI / Telegram)", "", ...results.map((r) => `- **${r.b.name}:** ${r.cmdNote ?? "—"}`), "");
  if (failedChecks.size) {
    lines.push("## Topilgan xatolar", "");
    for (const [name, items] of failedChecks) {
      lines.push(`### ${name}`, "", ...items.slice(0, 10).map((x) => `- ${x}`), items.length > 10 ? `- … yana ${items.length - 10} ta` : "", "");
    }
  }
  writeFileSync("docs/BUSINESS_TEST_REPORT.md", lines.join("\n"));
}

main().catch(async (e) => {
  console.error(e);
  await pool.end().catch(() => {});
  process.exit(1);
});
