/**
 * Branch simulation: enterprises that make goods in their own production sites,
 * move them through warehouses to their own shops, and sell wholesale on credit
 * to large buyers with credit limits and payment terms.
 *
 *   npm run sim:branches -- [--days 75] [--only 3]
 *
 * Everything runs through the same service layer the UI uses. Afterwards every
 * enterprise is audited: per-branch stock vs. movements, transfer pairing and
 * cost, branch P&L vs. company P&L and vs. an independent tally kept by the
 * simulation, credit limits (incl. a concurrent race), receivables aging vs. an
 * independent FIFO ledger, negative tests and tenant isolation.
 *
 * Writes docs/BRANCH_TEST_REPORT.md. Companies belong to filial@korxona.uz / Test12345!.
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { eq, ne, sql } from "drizzle-orm";
import { db, pool, schema, withSystem, withTenant, type Tx } from "../src/db";
import { hashPassword } from "../src/lib/auth/password";
import { AppError } from "../src/lib/errors";
import { createCompany } from "../src/lib/services/company";
import { accountBalances, counterpartyBalances, createTransaction, type SvcCtx } from "../src/lib/services/accounting";
import { createProduction, createPurchase, createSale, createTransfer, customerReceivable } from "../src/lib/services/inventory";
import { assertBranchEmpty, branchSummary } from "../src/lib/services/branches";
import { approvePayrollRun, createAdvance, createPayrollRun, payPayrollRun, updatePayrollItem } from "../src/lib/services/payroll";
import { upsertRate } from "../src/lib/services/rates";
import { branchProfit, debtTotals, inventoryReport, profitAndLoss, receivablesAging } from "../src/lib/services/reports";
import { addDaysISO, endOfMonthISO, startOfMonthISO, todayISO } from "../src/lib/utils";
import { ENTERPRISES, type BuyerDef, type Enterprise } from "./sim/branch-businesses";

const args = process.argv.slice(2);
const DAYS = Number(args[args.indexOf("--days") + 1] || 0) || 75;
const ONLY = args.includes("--only") ? Number(args[args.indexOf("--only") + 1]) : ENTERPRISES.length;
const CONCURRENCY = 4;

const usdRate = (day: number) => 12650 * (1 + 0.012 * Math.sin(day / 6 + 0.3));
const FRACTIONAL = new Set(["kg", "l", "m", "m²", "m³", "tonna", "dm²"]);
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const isAppError = (e: unknown, key?: string) => e instanceof AppError && (!key || e.key === key);

function prng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

type Stats = {
  retail: number; wholesale: number; wholesalePrepaid: number; limitRejected: number; purchases: number; productions: number;
  transfers: number; payments: number; expenses: number; payrollRuns: number;
};
type Check = { name: string; ok: boolean; detail?: string };
type Result = {
  e: Enterprise; ms: number; stats: Stats; checks: Check[];
  branches: { name: string; kind: string; revenue: number; net: number; stock: number }[];
  buyers: { name: string; limit: number; term: number; receivable: number; overdue: number; pays: string }[];
  totals: { revenue: number; net: number; receivable: number; overdue: number; stock: number };
};

/** Invoice ledger kept by the simulation itself — the independent truth for debts and aging. */
type Invoice = { date: string; open: number };

async function getTester() {
  const email = "filial@korxona.uz";
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (u) return u;
  const [n] = await db.insert(schema.users).values({ email, name: "Filial QA", passwordHash: await hashPassword("Test12345!") }).returning();
  return n!;
}

async function simulate(e: Enterprise, idx: number, userId: string): Promise<Result> {
  const t0 = Date.now();
  const rnd = prng(4242 + idx * 7919);
  const between = (a: number, c: number) => a + rnd() * (c - a);
  const int = (a: number, c: number) => Math.floor(between(a, c + 1));
  const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]!;
  const qtyFor = (unit: string, a: number, c: number) => (FRACTIONAL.has(unit) ? round(between(a, c), 3) : Math.max(1, int(a, c)));
  const fit = (unit: string, q: number) => (FRACTIONAL.has(unit) ? round(Math.max(0, q), 3) : Math.max(0, Math.floor(q + 1e-9)));

  const stats: Stats = { retail: 0, wholesale: 0, wholesalePrepaid: 0, limitRejected: 0, purchases: 0, productions: 0, transfers: 0, payments: 0, expenses: 0, payrollRuns: 0 };
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail: ok ? undefined : detail });

  const company = await withSystem((tx) => createCompany(tx, { name: e.name, ownerId: userId, locale: "uz", baseCurrency: e.base }));
  const cid = company.id;
  const ctx: SvcCtx = { companyId: cid, userId, baseCurrency: e.base };
  const today = todayISO();
  const start = addDaysISO(today, -(DAYS - 1));
  const dayNo = (d: string) => Math.round((Date.parse(d) - Date.parse(start)) / 86_400_000);
  const rateOn = (cur: string, d: string) => (cur === e.base ? 1 : usdRate(dayNo(d)));

  // ───────────── master data ─────────────
  const setup = await withTenant(cid, async (tx) => {
    const [main] = await tx.select().from(schema.branches).where(eq(schema.branches.companyId, cid));
    await tx.update(schema.branches).set({ name: e.branches[0]!.name, kind: e.branches[0]!.kind }).where(eq(schema.branches.id, main!.id));
    const rest = await tx.insert(schema.branches).values(e.branches.slice(1).map((b) => ({ companyId: cid, name: b.name, kind: b.kind }))).returning();
    const branches = [{ ...main!, name: e.branches[0]!.name, kind: e.branches[0]!.kind }, ...rest];

    const accs = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, cid));
    const bank = accs.find((a) => a.type === "bank")!;
    const mainCash = accs.find((a) => a.type === "cash")!;
    await tx.update(schema.accounts).set({ openingBalance: String(e.rent * 40) }).where(eq(schema.accounts.id, bank.id));
    await tx.update(schema.accounts).set({ openingBalance: String(e.rent * 2) }).where(eq(schema.accounts.id, mainCash.id));
    const desks = new Map<string, typeof bank>();
    for (const b of branches) {
      const [a] = await tx.insert(schema.accounts).values({ companyId: cid, name: `Kassa — ${b.name}`, type: "cash", currency: e.base, branchId: b.id }).returning();
      desks.set(b.id, a!);
    }
    const needsUsd = e.buyers.some((x) => x.currency === "USD");
    const [usd] = needsUsd
      ? await tx.insert(schema.accounts).values({ companyId: cid, name: "Valyuta hisobi (USD)", type: "bank", currency: "USD" }).returning()
      : [null];
    if (needsUsd) for (let d = start; d <= today; d = addDaysISO(d, 1)) await upsertRate(tx, cid, "USD", usdRate(dayNo(d)), d, "cbu");

    const raw = await tx.insert(schema.products).values(e.raw.map(([name, unit, , min], i) => ({ companyId: cid, name, unit, kind: "raw_material" as const, sku: `RM-${i + 1}`, minStock: String(min) }))).returning();
    const goods = await tx.insert(schema.products).values(e.products.map((p, i) => ({ companyId: cid, name: p.name, unit: p.unit, kind: "product" as const, sku: `FG-${i + 1}`, salePrice: String(p.price) }))).returning();
    const buyers = await tx.insert(schema.counterparties).values(e.buyers.map((b) => ({ companyId: cid, name: b.name, type: "customer" as const, creditLimit: String(b.limit), paymentTermDays: b.term, tin: String(300000000 + int(1, 99999999)) }))).returning();
    const suppliers = await tx.insert(schema.counterparties).values([
      { companyId: cid, name: `${e.sector} — xomashyo ta'minotchisi`, type: "supplier" as const },
      { companyId: cid, name: `${e.sector} — qadoq ta'minotchisi`, type: "supplier" as const },
    ]).returning();
    const emps = await tx.insert(schema.employees).values(e.staff.map(([fullName, position, salaryType, amount, bi]) => ({
      companyId: cid, fullName, position, salaryType, salaryAmount: String(amount), hiredAt: "2024-01-01", branchId: branches[bi]!.id,
    }))).returning();
    const cats = await tx.select().from(schema.categories).where(eq(schema.categories.companyId, cid));
    const cat = (n: string) => cats.find((c) => c.name === n)?.id ?? null;
    return { branches, bank, mainCash, desks, usd, raw, goods, buyers, suppliers, emps, cat };
  });

  const production = setup.branches.filter((b) => b.kind === "production");
  const factory = production[0]!;
  const warehouse = setup.branches.find((b) => b.kind === "warehouse") ?? null;
  const shops = setup.branches.filter((b) => b.kind === "trade");
  const source = warehouse ?? factory; // where shops and buyers are served from
  const buyerDef = new Map<string, BuyerDef>(setup.buyers.map((c, i) => [c.id, e.buyers[i]!]));
  const ledger = new Map<string, Invoice[]>(setup.buyers.map((c) => [c.id, []]));
  const ledgerOpen = (id: string) => ledger.get(id)!.reduce((s, i) => s + i.open, 0);
  const applyPayment = (id: string, amount: number) => {
    let rest = amount;
    for (const inv of ledger.get(id)!) {
      const a = Math.min(rest, inv.open);
      inv.open = round(inv.open - a, 2);
      rest = round(rest - a, 2);
      if (rest <= 0) break;
    }
  };

  // independent tallies for the branch P&L
  const tallyRevenue = new Map<string, number>();
  const tallyOpex = new Map<string | null, number>();
  const addTo = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, round((m.get(k) ?? 0) + v, 2));
  const credit = { overLimit: [] as string[], wrongReject: [] as string[], serviceOver: [] as string[] };

  // daily raw usage per production branch
  const rawUsage = new Map<string, number>();
  e.products.forEach((p) => {
    const made = (p.make[0] + p.make[1]) / 2;
    for (const [ri, q] of p.recipe) rawUsage.set(setup.raw[ri]!.id, (rawUsage.get(setup.raw[ri]!.id) ?? 0) + made * q);
  });
  // expected daily demand per shop per product
  const shopDemand = ((e.receipts[0] + e.receipts[1]) / 2) * ((e.lineQty[0] + e.lineQty[1]) / 2) * 1.3 / e.products.length;
  // expected daily demand per product (all shops + wholesale) — production keeps ~5 days of it in stock
  const orderAvg = e.buyers.reduce((s, b) => s + (b.order[0] + b.order[1]) / 2, 0) / e.buyers.length;
  const demand = shops.length * shopDemand + ((e.orders[0] + e.orders[1]) / 2) * orderAvg / e.products.length;

  const readStock = async (tx: Tx) => {
    const rows = await tx.execute<{ branch_id: string; product_id: string; quantity: string }>(sql`select branch_id, product_id, quantity from branch_stock where company_id = ${cid}`);
    const m = new Map<string, number>();
    for (const r of rows.rows) m.set(`${r.branch_id}:${r.product_id}`, Number(r.quantity));
    return (b: string, p: string) => m.get(`${b}:${p}`) ?? 0;
  };
  const attempt = async <T,>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<{ ok: true; v: T } | { ok: false; err: unknown }> => {
    try {
      return { ok: true, v: await tx.transaction(fn) };
    } catch (err) {
      if (isAppError(err)) return { ok: false, err };
      throw err;
    }
  };

  /** Wholesale sale with an independent credit-limit expectation. */
  const wholesale = async (tx: Tx, d: string, buyerId: string, productIdx: number, qty: number, opts: { prepayAll?: boolean } = {}) => {
    const def = buyerDef.get(buyerId)!;
    const p = e.products[productIdx]!;
    const cur = def.currency ?? e.base;
    const rate = rateOn(cur, d);
    const priceBase = Math.round(p.price * (1 - p.disc));
    const price = cur === e.base ? priceBase : round(priceBase / rate, 2);
    const total = round(qty * price, 2);
    const paid = opts.prepayAll ? total : round(total * (def.prepay ?? 0), 2);
    const unpaidBase = round((total - paid) * rate, 2);
    const expectReject = unpaidBase > 0 && ledgerOpen(buyerId) + unpaidBase > def.limit + 0.005;
    const borderline = Math.abs(ledgerOpen(buyerId) + unpaidBase - def.limit) < 2;
    const acc = cur === "USD" ? setup.usd! : setup.bank;
    const r = await attempt(tx, (sp) => createSale(sp, ctx, {
      branchId: source.id, date: d, counterpartyId: buyerId, currency: cur,
      items: [{ productId: setup.goods[productIdx]!.id, quantity: qty, price }], paidAmount: paid, accountId: paid > 0 ? acc.id : null, note: "Ulgurji",
    }));
    if (r.ok) {
      const sale = r.v.sale;
      const [{ paid: paidBase }] = (await tx.execute<{ paid: string }>(sql`select coalesce(sum(amount_base),0) paid from transactions where ref_type='sale' and ref_id=${sale.id}`)).rows as [{ paid: string }];
      ledger.get(buyerId)!.push({ date: d, open: round(Number(sale.totalBase) - Number(paidBase), 2) });
      addTo(tallyRevenue, source.id, round(total * rate, 2));
      if (expectReject && !borderline) credit.overLimit.push(`${d} ${def.name}: ${round(ledgerOpen(buyerId))} > ${def.limit}`);
      const svc = await customerReceivable(tx, cid, buyerId);
      if (svc > def.limit + 0.01) credit.serviceOver.push(`${d} ${def.name}: ${svc} > ${def.limit}`);
      if (opts.prepayAll) stats.wholesalePrepaid++;
      else stats.wholesale++;
      return "ok" as const;
    }
    if (isAppError(r.err, "inventory.creditLimitExceeded")) {
      stats.limitRejected++;
      if (!expectReject && !borderline) credit.wrongReject.push(`${d} ${def.name}: ${round(ledgerOpen(buyerId))} + ${unpaidBase} ≤ ${def.limit}`);
      return "limit" as const;
    }
    return "other" as const;
  };

  // ───────────── daily operations ─────────────
  for (let d = start; d <= today; d = addDaysISO(d, 1)) {
    const dow = new Date(d + "T00:00:00Z").getUTCDay();
    await withTenant(cid, async (tx) => {
      let qty = await readStock(tx);

      // 1. raw materials into the production site when below 3 days of use
      const items = setup.raw
        .filter((r) => qty(factory.id, r.id) < rawUsage.get(r.id)! * 3)
        .map((r) => {
          const def = e.raw[setup.raw.indexOf(r)]!;
          const need = rawUsage.get(r.id)! * 8;
          return { productId: r.id, quantity: FRACTIONAL.has(r.unit) ? round(need, 3) : Math.ceil(need), price: round(def[2] * between(0.97, 1.04), 0) };
        });
      if (items.length) {
        const total = items.reduce((s, i) => s + i.quantity * i.price, 0);
        const paidShare = pick([1, 1, 0.5, 0]);
        const sup = pick(setup.suppliers).id;
        let r = await attempt(tx, (sp) => createPurchase(sp, ctx, { branchId: factory.id, date: d, counterpartyId: sup, currency: e.base, items, paidAmount: round(total * paidShare, 2), accountId: setup.bank.id, note: null }));
        if (!r.ok) r = await attempt(tx, (sp) => createPurchase(sp, ctx, { branchId: factory.id, date: d, counterpartyId: sup, currency: e.base, items, paidAmount: 0, accountId: null, note: "kredit" }));
        if (r.ok) stats.purchases++;
        qty = await readStock(tx);
      }

      // 2. production — only while total stock of the product is below ~5 days of demand
      for (const [i, p] of e.products.entries()) {
        const onHand = setup.branches.reduce((s, b) => s + qty(b.id, setup.goods[i]!.id), 0);
        if (onHand > demand * 5 || rnd() > 0.92) continue;
        const q = qtyFor(p.unit, p.make[0], p.make[1]);
        const r = await attempt(tx, (sp) => createProduction(sp, ctx, {
          branchId: factory.id, date: d, productId: setup.goods[i]!.id, quantity: q,
          inputs: p.recipe.map(([ri, k]) => ({ productId: setup.raw[ri]!.id, quantity: round(k * q, 3) })),
          extraCost: round(e.rent * 0.004, 0), note: null,
        }));
        if (r.ok) stats.productions++;
      }
      qty = await readStock(tx);

      // 3. factory → warehouse: everything finished today
      if (warehouse) {
        const moveAll = setup.goods.map((g) => ({ productId: g.id, quantity: fit(g.unit, qty(factory.id, g.id)) })).filter((x) => x.quantity > 0);
        if (moveAll.length) {
          await createTransfer(tx, ctx, { date: d, fromBranchId: factory.id, toBranchId: warehouse.id, items: moveAll, note: "Kunlik jo'natma" });
          stats.transfers++;
          qty = await readStock(tx);
        }
      }

      // 4. restock shops (up to 3 days of demand) and pay for the delivery
      for (const shop of shops) {
        const lines = setup.goods
          .map((g) => {
            const have = qty(shop.id, g.id);
            if (have >= shopDemand * 1.5) return null;
            const avail = qty(source.id, g.id) * 0.45;
            return { productId: g.id, quantity: fit(g.unit, Math.min(shopDemand * 3 - have, avail)) };
          })
          .filter((x): x is { productId: string; quantity: number } => !!x && x.quantity > 0);
        if (!lines.length) continue;
        await createTransfer(tx, ctx, { date: d, fromBranchId: source.id, toBranchId: shop.id, items: lines, note: "Do'kon to'ldirish" });
        stats.transfers++;
        const fuel = round(e.rent * 0.003, 0);
        const r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: d, accountId: setup.bank.id, amount: fuel, categoryId: setup.cat("Transport"), branchId: shop.id, description: `Yetkazib berish → ${shop.name}` }));
        if (r.ok) { stats.expenses++; addTo(tallyOpex, shop.id, fuel); }
        qty = await readStock(tx);
      }

      // 5. retail at every shop — only what that shop holds
      for (const shop of shops) {
        const n = int(e.receipts[0], e.receipts[1]);
        for (let k = 0; k < n; k++) {
          const lines = [pick(setup.goods), ...(rnd() < 0.3 ? [pick(setup.goods)] : [])]
            .filter((v, j, a) => a.findIndex((x) => x.id === v.id) === j)
            .map((g) => {
              const p = e.products[setup.goods.indexOf(g)]!;
              const q = Math.min(qtyFor(p.unit, e.lineQty[0], e.lineQty[1]), fit(p.unit, qty(shop.id, g.id)));
              return { productId: g.id, quantity: q, price: p.price };
            })
            .filter((l) => l.quantity > 0);
          if (!lines.length) continue;
          const total = round(lines.reduce((s, l) => s + l.quantity * l.price, 0), 2);
          const acc = rnd() < 0.7 ? setup.desks.get(shop.id)! : setup.bank; // cash at the till or card
          const r = await attempt(tx, (sp) => createSale(sp, ctx, { branchId: shop.id, date: d, counterpartyId: null, currency: e.base, items: lines, paidAmount: total, accountId: acc.id, note: null }));
          if (r.ok) {
            stats.retail++;
            addTo(tallyRevenue, shop.id, total);
            qty = await readStock(tx);
          }
        }
      }

      // 6. wholesale orders from the warehouse / factory
      const n = int(e.orders[0], e.orders[1]);
      for (let k = 0; k < n; k++) {
        const buyer = pick(setup.buyers);
        const pi = int(0, e.products.length - 1);
        const p = e.products[pi]!;
        const want = qtyFor(p.unit, buyerDef.get(buyer.id)!.order[0], buyerDef.get(buyer.id)!.order[1]);
        const q = Math.min(want, fit(p.unit, qty(source.id, setup.goods[pi]!.id) * 0.8));
        if (q <= 0) continue;
        const res = await wholesale(tx, d, buyer.id, pi, q);
        // a reliable buyer that hit its limit pays this order up front instead
        if (res === "limit" && buyerDef.get(buyer.id)!.pays === "on_time" && rnd() < 0.5) await wholesale(tx, d, buyer.id, pi, q, { prepayAll: true });
        qty = await readStock(tx);
      }

      // 7. buyers pay according to their discipline (FIFO against the oldest invoices)
      for (const c of setup.buyers) {
        const def = buyerDef.get(c.id)!;
        const inv = ledger.get(c.id)!;
        const dueBy = (lag: number) => inv.filter((i) => i.open > 0 && addDaysISO(i.date, def.term + lag) <= d).reduce((s, i) => s + i.open, 0);
        let amount = 0;
        if (def.pays === "on_time" && rnd() < 0.6) amount = dueBy(-2);
        if (def.pays === "late" && rnd() < 0.3) amount = dueBy(20);
        if (def.pays === "bad" && rnd() < 0.06) amount = round(dueBy(0) * 0.25, 2);
        amount = round(amount, 2);
        if (amount <= 0) continue;
        await createTransaction(tx, ctx, { type: "income", date: d, accountId: setup.bank.id, amount, counterpartyId: c.id, description: "Ulgurji qarz to'lovi" });
        applyPayment(c.id, amount);
        stats.payments++;
      }

      // 8. branch expenses
      const spend = async (branchId: string | null, accountId: string, amount: number, category: string, desc: string) => {
        const r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: d, accountId, amount: round(amount, 0), categoryId: setup.cat(category), branchId, description: desc }));
        if (r.ok) { stats.expenses++; addTo(tallyOpex, branchId, round(amount, 0)); }
      };
      const RENT = { production: 1, warehouse: 0.5, trade: 0.3 } as const;
      if (d.endsWith("-05")) for (const b of setup.branches) await spend(b.id, setup.bank.id, e.rent * RENT[b.kind], "Ijara", `Ijara — ${b.name}`);
      if (d.endsWith("-12")) await spend(factory.id, setup.bank.id, e.rent * 0.6, "Kommunal", "Elektr va gaz (sex)");
      if (d.endsWith("-20")) await spend(null, setup.bank.id, e.rent * 0.8, "Soliqlar", "Soliq to'lovi");
      if (rnd() < 0.25) {
        const shop = pick(shops);
        // paid from the shop's own till → the branch comes from the account
        const amount = round(e.rent * between(0.002, 0.01), 0);
        const r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: d, accountId: setup.desks.get(shop.id)!.id, amount, categoryId: setup.cat("Xo'jalik xarajatlari"), description: "Do'kon xo'jalik xarajati" }));
        if (r.ok) { stats.expenses++; addTo(tallyOpex, shop.id, amount); }
      }

      // 9. Saturday: shop tills are collected to the bank
      if (dow === 6) {
        for (const shop of shops) {
          const desk = setup.desks.get(shop.id)!;
          const bal = (await accountBalances(tx, cid, [desk.id])).get(desk.id) ?? 0;
          if (bal > 1) await createTransaction(tx, ctx, { type: "transfer", date: d, accountId: desk.id, toAccountId: setup.bank.id, amount: round(bal * 0.9, 2), description: "Inkassatsiya" });
        }
      }
      // 10. Wednesday: pay suppliers
      if (dow === 3) {
        for (const c of (await counterpartyBalances(tx, cid)).filter((x) => x.payable > 1)) {
          await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: d, accountId: setup.bank.id, amount: round(c.payable, 2), counterpartyId: c.id, description: "Ta'minotchiga to'lov" }));
        }
      }
      // 11. advances on the 15th
      if (d.endsWith("-15")) {
        for (const em of setup.emps.filter((x) => x.salaryType === "monthly").slice(0, 2)) {
          await attempt(tx, (sp) => createAdvance(sp, ctx, { employeeId: em.id, amount: round(Number(em.salaryAmount) * 0.3, -3), date: d, accountId: setup.bank.id, note: null }));
        }
      }
    });

    // payroll: closed months are approved and paid, the running month stays a draft
    if (d === endOfMonthISO(d) || d === today) {
      await withTenant(cid, async (tx) => {
        const run = await createPayrollRun(tx, ctx, { title: `Ish haqi ${d.slice(0, 7)}`, periodStart: startOfMonthISO(d), periodEnd: d, workingDays: 22 });
        stats.payrollRuns++;
        for (const it of await tx.select().from(schema.payrollItems).where(eq(schema.payrollItems.payrollRunId, run.id))) {
          if (it.salaryType === "daily") await updatePayrollItem(tx, ctx, { itemId: it.id, daysWorked: int(18, 26), bonus: 0, deduction: 0 });
        }
        if (d === endOfMonthISO(d) && d !== today) {
          await approvePayrollRun(tx, ctx, run.id);
          await attempt(tx, (sp) => payPayrollRun(sp, ctx, run.id, setup.bank.id, d));
        }
      });
    }
  }

  // ───────────── concurrency tests (separate connections) ─────────────
  {
    // A. two credit sales at once: each fits the remaining limit alone, together they do not
    const def = e.buyers.findIndex((b) => !b.currency);
    const buyer = setup.buyers[def]!;
    const pi = 0;
    const priceBase = Math.round(e.products[pi]!.price * (1 - e.products[pi]!.disc));
    const unit = e.products[pi]!.unit;
    const q = FRACTIONAL.has(unit) ? 1 : 1;
    const before = await withTenant(cid, (tx) => customerReceivable(tx, cid, buyer.id));
    const raceLimit = round(before + priceBase * q * 1.5, 2);
    await withTenant(cid, (tx) => tx.update(schema.counterparties).set({ creditLimit: String(raceLimit) }).where(eq(schema.counterparties.id, buyer.id)));
    const stockOk = await withTenant(cid, async (tx) => (await readStock(tx))(source.id, setup.goods[pi]!.id) >= 2 * q);
    if (stockOk) {
      const one = () => withTenant(cid, (tx) => createSale(tx, ctx, { branchId: source.id, date: today, counterpartyId: buyer.id, currency: e.base, items: [{ productId: setup.goods[pi]!.id, quantity: q, price: priceBase }], paidAmount: 0, accountId: null, note: "race" }))
        .then((r) => ({ ok: true as const, r }), (err) => ({ ok: false as const, err }));
      const res = await Promise.all([one(), one()]);
      const okN = res.filter((x) => x.ok).length;
      const limitN = res.filter((x) => !x.ok && isAppError(x.err, "inventory.creditLimitExceeded")).length;
      check("Bir vaqtdagi ikki nasiya savdo kredit limitini birga oshira olmaydi (qulf)", okN === 1 && limitN === 1, `ok=${okN}, limit=${limitN}, ${res.filter((x) => !x.ok).map((x) => String((x as { err: unknown }).err)).join("; ")}`);
      for (const x of res) {
        if (!x.ok) continue;
        ledger.get(buyer.id)!.push({ date: today, open: Number(x.r.sale.totalBase) });
        addTo(tallyRevenue, source.id, Number(x.r.sale.totalBase));
      }
    }
    await withTenant(cid, (tx) => tx.update(schema.counterparties).set({ creditLimit: String(e.buyers[def]!.limit) }).where(eq(schema.counterparties.id, buyer.id)));

    // B. opposite transfers at the same time must not deadlock
    const shop = shops[0]!;
    const g = setup.goods.find(() => true)!;
    const enough = await withTenant(cid, async (tx) => { const s = await readStock(tx); return s(source.id, g.id) >= 4 && s(shop.id, g.id) >= 4; });
    if (enough) {
      const mv = (from: string, to: string) => withTenant(cid, (tx) => createTransfer(tx, ctx, { date: today, fromBranchId: from, toBranchId: to, items: [{ productId: g.id, quantity: 1 }], note: "race" })).then(() => true, (err) => String(err));
      const res = await Promise.all([mv(source.id, shop.id), mv(shop.id, source.id), mv(source.id, shop.id), mv(shop.id, source.id)]);
      check("Qarama-qarshi ko'chirishlar bir vaqtda — deadlock yo'q", res.every((x) => x === true), res.filter((x) => x !== true).join("; "));
    }
  }

  // ───────────── negative tests ─────────────
  await withTenant(cid, async (tx) => {
    const qty = await readStock(tx);
    const counts = async () => (await tx.execute<{ s: string; t: string; m: string; q: string }>(sql`
      select (select count(*) from sales where company_id=${cid}) s, (select count(*) from stock_transfers where company_id=${cid}) t,
             (select count(*) from stock_movements where company_id=${cid}) m, (select coalesce(sum(quantity),0) from branch_stock where company_id=${cid}) q`)).rows[0]!;
    const same = (a: Awaited<ReturnType<typeof counts>>, b: Awaited<ReturnType<typeof counts>>) => a.s === b.s && a.t === b.t && a.m === b.m && Number(a.q) === Number(b.q);

    // shop lacks the product although the company has it elsewhere
    const shop = shops[0]!;
    const g = setup.goods.find((x) => qty(source.id, x.id) > qty(shop.id, x.id) + 1) ?? setup.goods[0]!;
    const want = fit(g.unit, qty(shop.id, g.id)) + 1;
    let c0 = await counts();
    let r: { ok: boolean; err?: unknown } = await attempt(tx, (sp) => createSale(sp, ctx, { branchId: shop.id, date: today, counterpartyId: null, currency: e.base, items: [{ productId: g.id, quantity: want, price: 1000 }], paidAmount: round(want * 1000, 2), accountId: setup.desks.get(shop.id)!.id, note: null }));
    check("Do'konda yetmagan tovar boshqa filialda bo'lsa ham sotilmaydi, hech narsa yozilmaydi", !r.ok && isAppError(r.err, "inventory.insufficientStock") && same(c0, await counts()), r.ok ? "o'tib ketdi" : String(r.err));

    // transfer more than the source holds
    const over = fit(g.unit, qty(source.id, g.id)) + 5;
    c0 = await counts();
    r = await attempt(tx, (sp) => createTransfer(sp, ctx, { date: today, fromBranchId: source.id, toBranchId: shop.id, items: [{ productId: g.id, quantity: over }], note: null }));
    check("Manbada yo'q miqdorni ko'chirish rad etiladi, qoldiq o'zgarmaydi", !r.ok && isAppError(r.err, "inventory.insufficientStock") && same(c0, await counts()), r.ok ? "o'tib ketdi" : String(r.err));

    r = await attempt(tx, (sp) => createTransfer(sp, ctx, { date: today, fromBranchId: shop.id, toBranchId: shop.id, items: [{ productId: g.id, quantity: 1 }], note: null }));
    check("Filialning o'ziga ko'chirish rad etiladi", !r.ok && isAppError(r.err, "branches.sameBranch"), r.ok ? "o'tib ketdi" : String(r.err));

    const p0 = e.products[0]!;
    r = await attempt(tx, (sp) => createProduction(sp, ctx, { branchId: shop.id, date: today, productId: setup.goods[0]!.id, quantity: 1, inputs: p0.recipe.map(([ri, k]) => ({ productId: setup.raw[ri]!.id, quantity: k })), extraCost: 0, note: null }));
    check("Do'konda ishlab chiqarish rad etiladi", !r.ok && isAppError(r.err, "branches.wrongKind"), r.ok ? "o'tib ketdi" : String(r.err));

    // credit limit: with only half a unit of limit left, a one-unit credit order is refused;
    // the same order paid up front is accepted. The real limit is restored afterwards.
    const bi = e.buyers.findIndex((b) => !b.currency);
    const buyer = setup.buyers[bi]!;
    const pi = setup.goods.findIndex((x) => qty(source.id, x.id) >= 1);
    if (pi >= 0) {
      const price = Math.round(e.products[pi]!.price * (1 - e.products[pi]!.disc));
      const debt = await customerReceivable(tx, cid, buyer.id);
      await tx.update(schema.counterparties).set({ creditLimit: String(round(debt + price / 2, 2)) }).where(eq(schema.counterparties.id, buyer.id));
      const line = { productId: setup.goods[pi]!.id, quantity: 1, price };
      c0 = await counts();
      r = await attempt(tx, (sp) => createSale(sp, ctx, { branchId: source.id, date: today, counterpartyId: buyer.id, currency: e.base, items: [line], paidAmount: 0, accountId: null, note: null }));
      check("Kredit limitidan oshadigan nasiya rad etiladi, hech narsa yozilmaydi", !r.ok && isAppError(r.err, "inventory.creditLimitExceeded") && same(c0, await counts()), r.ok ? "o'tib ketdi" : String(r.err));
      r = await attempt(tx, (sp) => createSale(sp, ctx, { branchId: source.id, date: today, counterpartyId: buyer.id, currency: e.base, items: [line], paidAmount: price, accountId: setup.bank.id, note: null }));
      check("Xuddi shu buyurtma to'liq oldindan to'lansa qabul qilinadi", r.ok, r.ok ? "" : String(r.err));
      if (r.ok) {
        addTo(tallyRevenue, source.id, price);
        ledger.get(buyer.id)!.push({ date: today, open: 0 });
      }
      await tx.update(schema.counterparties).set({ creditLimit: String(e.buyers[bi]!.limit) }).where(eq(schema.counterparties.id, buyer.id));
    } else {
      check("Kredit limitidan oshadigan nasiya rad etiladi, hech narsa yozilmaydi", false, "omborda tovar yo'q");
    }

    // archived branch
    const [closed] = await tx.insert(schema.branches).values({ companyId: cid, name: "Yopilgan do'kon", kind: "trade" }).returning();
    await assertBranchEmpty(tx, cid, closed!.id);
    await tx.update(schema.branches).set({ isArchived: true }).where(eq(schema.branches.id, closed!.id));
    r = await attempt(tx, (sp) => createTransfer(sp, ctx, { date: today, fromBranchId: source.id, toBranchId: closed!.id, items: [{ productId: g.id, quantity: 1 }], note: null }));
    check("Arxivlangan filialga ko'chirib bo'lmaydi", !r.ok && isAppError(r.err, "branches.unavailable"), r.ok ? "o'tib ketdi" : String(r.err));
    let err: unknown = null;
    await tx.transaction((sp) => assertBranchEmpty(sp, cid, shop.id)).catch((x) => (err = x));
    check("Qoldig'i bor filialni arxivlab bo'lmaydi", isAppError(err, "branches.notEmpty"), String(err));
  });

  // a branch of another tenant must be rejected everywhere
  const foreign = await withSystem(async (tx) => (await tx.select({ id: schema.branches.id }).from(schema.branches).where(ne(schema.branches.companyId, cid)).limit(1))[0]?.id);
  if (foreign) {
    await withTenant(cid, async (tx) => {
      const shop = shops[0]!;
      const g = setup.goods[0]!;
      let r: { ok: boolean; err?: unknown } = await attempt(tx, (sp) => createSale(sp, ctx, { branchId: foreign, date: today, counterpartyId: null, currency: e.base, items: [{ productId: g.id, quantity: 1, price: 1 }], paidAmount: 1, accountId: setup.bank.id, note: null }));
      const a = !r.ok && isAppError(r.err, "branches.unavailable");
      r = await attempt(tx, (sp) => createTransfer(sp, ctx, { date: today, fromBranchId: shop.id, toBranchId: foreign, items: [{ productId: g.id, quantity: 1 }], note: null }));
      const b = !r.ok && isAppError(r.err, "branches.unavailable");
      r = await attempt(tx, (sp) => createTransaction(sp, ctx, { type: "expense", date: today, accountId: setup.bank.id, amount: 1, branchId: foreign, description: "x" }));
      const c = !r.ok && isAppError(r.err, "branches.unavailable");
      check("Boshqa korxona filiali (savdo, ko'chirish, xarajat) qabul qilinmaydi", a && b && c, `sale=${a} transfer=${b} expense=${c}`);
    });
  }

  // ───────────── invariants ─────────────
  const range = { from: start, to: today };
  const out = await withTenant(cid, async (tx) => {
    const q = async <T extends Record<string, unknown>>(s: ReturnType<typeof sql>) => (await tx.execute<T>(s)).rows;

    const badBranch = await q<{ branch: string; product: string; q: string; moved: string; last: string }>(sql`
      with mv as (
        select branch_id, product_id, sum(case when type='in' then quantity else -quantity end) moved,
               (array_agg(branch_balance_after order by seq desc))[1] last
        from stock_movements where company_id = ${cid} group by branch_id, product_id)
      select b.name branch, p.name product, coalesce(bs.quantity,0) q, coalesce(mv.moved,0) moved, coalesce(mv.last,0) last
      from mv full join branch_stock bs on bs.branch_id = mv.branch_id and bs.product_id = mv.product_id
      join branches b on b.id = coalesce(mv.branch_id, bs.branch_id) join products p on p.id = coalesce(mv.product_id, bs.product_id)
      where abs(coalesce(bs.quantity,0) - coalesce(mv.moved,0)) > 0.0005 or coalesce(bs.quantity,0) < -0.0005
         or abs(coalesce(mv.last,0) - coalesce(bs.quantity,0)) > 0.0005`);
    check("Har bir filial qoldig'i = shu filial harakatlari yig'indisi, manfiy emas", badBranch.length === 0, badBranch.slice(0, 3).map((x) => `${x.branch}/${x.product}: ${x.q} vs ${x.moved} (last ${x.last})`).join("; "));

    const badSum = await q<{ name: string; quantity: string; s: string }>(sql`
      select p.name, p.quantity, coalesce(sum(bs.quantity),0) s from products p left join branch_stock bs on bs.product_id = p.id
      where p.company_id = ${cid} group by p.id having abs(p.quantity - coalesce(sum(bs.quantity),0)) > 0.0005`);
    check("Filiallar qoldig'i yig'indisi = korxona qoldig'i", badSum.length === 0, badSum.map((x) => `${x.name}: ${x.quantity} vs ${x.s}`).join("; "));

    const chain = await q<{ name: string; quantity: string; moved: string; last: string | null }>(sql`
      select p.name, p.quantity, coalesce(sum(case when m.type='in' then m.quantity else -m.quantity end),0) moved,
        (select balance_after from stock_movements x where x.product_id = p.id order by x.seq desc limit 1) last
      from products p left join stock_movements m on m.product_id = p.id where p.company_id = ${cid} group by p.id`);
    const badChain = chain.filter((s) => Math.abs(Number(s.quantity) - Number(s.moved)) > 0.0005 || (s.last !== null && Math.abs(Number(s.last) - Number(s.quantity)) > 0.0005));
    check("Korxona bo'yicha harakatlar zanjiri izchil", badChain.length === 0, badChain.map((s) => `${s.name}: ${s.quantity}/${s.moved}/${s.last}`).join("; "));

    const badTransfer = await q<{ number: number; name: string; outs: string; ins: string }>(sql`
      select t.number, p.name,
        (select count(*) from stock_movements m where m.ref_type='transfer' and m.ref_id=t.id and m.product_id=i.product_id and m.type='out'
           and m.reason='transfer_out' and m.branch_id=t.from_branch_id and m.quantity=i.quantity and m.unit_cost=i.unit_cost) outs,
        (select count(*) from stock_movements m where m.ref_type='transfer' and m.ref_id=t.id and m.product_id=i.product_id and m.type='in'
           and m.reason='transfer_in' and m.branch_id=t.to_branch_id and m.quantity=i.quantity and m.unit_cost=i.unit_cost and m.avg_cost_after=i.unit_cost) ins
      from stock_transfers t join stock_transfer_items i on i.transfer_id = t.id join products p on p.id = i.product_id
      where t.company_id = ${cid}`);
    const tb = badTransfer.filter((x) => x.outs !== "1" || x.ins !== "1");
    check("Har bir ko'chirish: manbada chiqim = qabulda kirim, tannarx va o'rtacha narx o'zgarmaydi", tb.length === 0 && badTransfer.length > 0, tb.slice(0, 3).map((x) => `#${x.number} ${x.name}: out ${x.outs} in ${x.ins}`).join("; ") || "ko'chirish yo'q");

    const tCost = await q<{ number: number }>(sql`
      select t.number from stock_transfers t join stock_transfer_items i on i.transfer_id = t.id where t.company_id = ${cid}
      group by t.id having abs(t.total_cost - sum(i.quantity * i.unit_cost)) > 0.01 * count(*) + 0.01 or bool_or(t.from_branch_id = t.to_branch_id)`);
    check("Ko'chirish hujjati qiymati = qatorlar yig'indisi", tCost.length === 0, tCost.map((x) => `#${x.number}`).join(", "));

    const wrongPlace = await q<{ kind: string; n: string }>(sql`
      select 'production@trade' kind, count(*) n from productions x join branches b on b.id = x.branch_id where x.company_id = ${cid} and b.kind = 'trade'
      union all select 'sale-move', count(*) from stock_movements m join sales s on m.ref_type='sale' and m.ref_id=s.id where s.company_id = ${cid} and m.branch_id <> s.branch_id
      union all select 'purchase-move', count(*) from stock_movements m join purchases s on m.ref_type='purchase' and m.ref_id=s.id where s.company_id = ${cid} and m.branch_id <> s.branch_id
      union all select 'production-move', count(*) from stock_movements m join productions s on m.ref_type='production' and m.ref_id=s.id where s.company_id = ${cid} and m.branch_id <> s.branch_id
      union all select 'sale-money', count(*) from transactions t join sales s on t.ref_type='sale' and t.ref_id=s.id where s.company_id = ${cid} and t.branch_id is distinct from s.branch_id`);
    const wp = wrongPlace.filter((x) => x.n !== "0");
    check("Hujjat harakatlari va pullari hujjat filialida (sexdan tashqarida ishlab chiqarish yo'q)", wp.length === 0, wp.map((x) => `${x.kind}: ${x.n}`).join("; "));

    const bals = await accountBalances(tx, cid);
    const accs = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, cid));
    const neg = accs.filter((a) => (bals.get(a.id) ?? 0) < -0.005);
    check("Hech bir hisob (filial kassalari ham) minusga tushmagan", neg.length === 0, neg.map((a) => `${a.name}: ${bals.get(a.id)}`).join("; "));

    // branch P&L: adds up to the company P&L and matches the simulation's own tally
    const pnl = await profitAndLoss(tx, cid, range);
    const bp = await branchProfit(tx, cid, range);
    const sum = (k: "salesRevenue" | "cogs" | "otherIncome" | "opex" | "payroll" | "netProfit") => round(bp.reduce((s, r) => s + r[k], 0), 2);
    const diffs = ([["salesRevenue", pnl.salesRevenue], ["cogs", pnl.cogs], ["otherIncome", pnl.otherIncome], ["opex", pnl.opex], ["payroll", pnl.payroll], ["netProfit", pnl.netProfit]] as const)
      .filter(([k, v]) => Math.abs(sum(k) - v) > 0.05).map(([k, v]) => `${k}: ${sum(k)} vs ${v}`);
    check("Filiallar foydasi yig'indisi = korxona foyda-zarari (har bir qator)", diffs.length === 0, diffs.join("; "));

    const tol = 1 + 0.01 * (stats.retail + stats.wholesale + stats.wholesalePrepaid); // USD invoices round to the cent each
    const revDiff = bp.filter((r) => r.branchId && Math.abs(r.salesRevenue - (tallyRevenue.get(r.branchId) ?? 0)) > tol)
      .map((r) => `${r.name}: ${r.salesRevenue} vs ${tallyRevenue.get(r.branchId!) ?? 0}`);
    check("Har bir filial savdo tushumi = simulyatsiya hisobi", revDiff.length === 0, revDiff.join("; "));
    const opexDiff = bp.filter((r) => Math.abs(r.opex - (tallyOpex.get(r.branchId) ?? 0)) > 0.5).map((r) => `${r.name ?? "umumiy"}: ${r.opex} vs ${tallyOpex.get(r.branchId) ?? 0}`);
    check("Har bir filial xarajati (ijara, transport, kassa xarajati) = simulyatsiya hisobi", opexDiff.length === 0, opexDiff.join("; "));

    const pay = await q<{ branch_id: string | null; g: string }>(sql`
      select e.branch_id, sum(pi.gross) g from payroll_items pi join payroll_runs pr on pr.id = pi.payroll_run_id join employees e on e.id = pi.employee_id
      where pr.company_id = ${cid} and pr.status in ('approved','paid') and pr.period_end between ${range.from} and ${range.to} group by e.branch_id`);
    const payDiff = pay.filter((x) => Math.abs(Number(x.g) - (bp.find((r) => r.branchId === x.branch_id)?.payroll ?? 0)) > 0.05).map((x) => `${x.branch_id}: ${x.g}`);
    check("Ish haqi xodim ishlaydigan filialga yoziladi", payDiff.length === 0 && pay.length > 0, payDiff.join("; ") || "vedomost yo'q");

    // stock value is the same per branch and per company
    const summary = await branchSummary(tx, cid);
    const inv = await inventoryReport(tx, cid, range);
    const byBranch = round([...summary.values()].reduce((s, x) => s + x.value, 0), 0);
    const byCompany = round(inv.reduce((s, r) => s + r.value, 0), 0);
    check("Filiallar bo'yicha ombor qiymati = korxona ombor qiymati", Math.abs(byBranch - byCompany) <= Math.max(1, byCompany * 1e-6), `${byBranch} vs ${byCompany}`);
    const invBad = inv.filter((r) => Math.abs(r.opening + r.qtyIn - r.qtyOut - r.quantity) > 0.0005);
    check("Ombor hisoboti: ko'chirishlar kirim/chiqimni sun'iy oshirmaydi (boshlang'ich + kirim − chiqim = qoldiq)", invBad.length === 0, invBad.map((r) => r.name).join(", "));

    // credit limits and receivables
    check("Kredit limitidan oshgan nasiya savdo o'tmagan (har bir savdoda mustaqil hisob)", credit.overLimit.length === 0 && credit.serviceOver.length === 0, [...credit.overLimit, ...credit.serviceOver].slice(0, 3).join("; "));
    check("Limit ichidagi savdo asossiz rad etilmagan", credit.wrongReject.length === 0, credit.wrongReject.slice(0, 3).join("; "));
    const debts = await debtTotals(tx, cid);
    const ledgerDiff = setup.buyers.map((c) => ({ c, svc: debts.rows.find((r) => r.id === c.id)?.receivable ?? 0, mine: round(ledgerOpen(c.id), 2) }))
      .filter((x) => Math.abs(x.svc - x.mine) > 1);
    check("Har bir ulgurji xaridor qarzi = mustaqil hisob-faktura daftari", ledgerDiff.length === 0, ledgerDiff.map((x) => `${x.c.name}: ${x.svc} vs ${x.mine}`).join("; "));
    const limits = await tx.select().from(schema.counterparties).where(eq(schema.counterparties.companyId, cid));
    const overNow = limits.filter((c) => c.creditLimit != null && (debts.rows.find((r) => r.id === c.id)?.receivable ?? 0) > Number(c.creditLimit) + 0.01);
    check("Yakunda hech bir xaridor qarzi limitdan oshmagan", overNow.length === 0, overNow.map((c) => c.name).join(", "));

    const aging = await receivablesAging(tx, cid, today);
    const agingBad = aging.filter((a) => Math.abs(a.total - (debts.rows.find((r) => r.id === a.id)?.receivable ?? 0)) > 0.5);
    check("Qarz muddati hisoboti jami = qarz qoldig'i", agingBad.length === 0, agingBad.map((a) => `${a.name}: ${a.total}`).join("; "));
    const myOverdue = (id: string) => {
      const def = buyerDef.get(id)!;
      return round(ledger.get(id)!.filter((i) => i.open > 0 && addDaysISO(i.date, def.term) < today).reduce((s, i) => s + i.open, 0), 2);
    };
    const overdueBad = setup.buyers.filter((c) => Math.abs((aging.find((a) => a.id === c.id)?.overdue ?? 0) - myOverdue(c.id)) > 1)
      .map((c) => `${c.name}: ${aging.find((a) => a.id === c.id)?.overdue ?? 0} vs ${myOverdue(c.id)}`);
    check("Muddati o'tgan qarz (FIFO) = mustaqil hisob", overdueBad.length === 0, overdueBad.join("; "));
    const badPayer = setup.buyers.find((c) => buyerDef.get(c.id)!.pays === "bad");
    const goodPayer = setup.buyers.find((c) => buyerDef.get(c.id)!.pays === "on_time");
    const ov = (c?: { id: string }) => (c ? aging.find((a) => a.id === c.id)?.overdue ?? 0 : 0);
    check("Hisobot intizomsiz xaridorni ajratib ko'rsatadi (muddati o'tgan qarz bor)", !badPayer || ov(badPayer) > ov(goodPayer), `bad=${ov(badPayer)} good=${ov(goodPayer)}`);

    // tenant isolation for the new tables
    const leak = await q<{ n: string }>(sql`
      select (select count(*) from branches where company_id <> ${cid}) + (select count(*) from branch_stock where company_id <> ${cid})
           + (select count(*) from stock_transfers where company_id <> ${cid}) + (select count(*) from stock_transfer_items where company_id <> ${cid}) n`);
    check("Boshqa korxonalar filiallari va ko'chirishlari ko'rinmaydi (RLS)", leak[0]!.n === "0", `${leak[0]!.n} ta begona yozuv`);

    const finite = (o: unknown) => !JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "NaN!" : v)).includes("NaN!");
    check("Filial va qarz hisobotlarida NaN/Infinity yo'q", [bp, aging, inv, pnl].every(finite), "NaN");

    const names = new Map(setup.branches.map((b) => [b.id, b]));
    return {
      branches: bp.filter((r) => r.branchId && names.has(r.branchId)).map((r) => ({ name: r.name!, kind: r.kind!, revenue: r.salesRevenue, net: r.netProfit, stock: summary.get(r.branchId!)?.value ?? 0 })),
      buyers: setup.buyers.map((c) => {
        const def = buyerDef.get(c.id)!;
        return { name: c.name, limit: def.limit, term: def.term, pays: def.pays, receivable: debts.rows.find((r) => r.id === c.id)?.receivable ?? 0, overdue: aging.find((a) => a.id === c.id)?.overdue ?? 0 };
      }),
      totals: { revenue: pnl.revenue, net: pnl.netProfit, receivable: debts.receivable, overdue: aging.reduce((s, a) => s + a.overdue, 0), stock: byCompany },
    };
  });

  return { e, ms: Date.now() - t0, stats, checks, ...out };
}

async function main() {
  const tester = await getTester();
  await withSystem((tx) => tx.execute(sql`delete from companies where created_by = ${tester.id}`));
  const list = ENTERPRISES.slice(0, ONLY);
  const results: Result[] = [];
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const e = list[i]!;
      try {
        const r = await simulate(e, i, tester.id);
        results[i] = r;
        const failed = r.checks.filter((c) => !c.ok);
        console.log(`${failed.length ? "✗" : "✓"} ${String(i + 1).padStart(2)}. ${e.name} — ${r.checks.length - failed.length}/${r.checks.length} ok, ${(r.ms / 1000).toFixed(1)}s`);
        for (const f of failed) console.log(`     ✗ ${f.name}: ${f.detail}`);
      } catch (err) {
        console.log(`✗ ${i + 1}. ${e.name}: CRASH ${(err as Error).stack?.split("\n").slice(0, 5).join(" | ")}`);
        results[i] = { e, ms: 0, stats: {} as Stats, checks: [{ name: "Simulyatsiya xatosiz yakunlandi", ok: false, detail: String(err) }], branches: [], buyers: [], totals: {} as Result["totals"] };
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  writeReport(results.filter(Boolean));
  await pool.end();
  const bad = results.filter((r) => r.checks.some((c) => !c.ok)).length;
  console.log(`\n${results.length - bad}/${results.length} enterprises passed every check.`);
  process.exit(bad ? 1 : 0);
}

function fmt(v: number) {
  if (v == null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  return a >= 1e9 ? `${(v / 1e9).toFixed(2)} mlrd` : a >= 1e6 ? `${(v / 1e6).toFixed(1)} mln` : a >= 1e3 ? `${(v / 1e3).toFixed(0)} ming` : v.toFixed(0);
}

const KIND = { production: "ishlab chiqarish", trade: "do'kon", warehouse: "ombor" } as Record<string, string>;
const PAYS = { on_time: "o'z vaqtida", late: "kechiktiradi", bad: "intizomsiz" } as Record<string, string>;

function writeReport(results: Result[]) {
  const total = results.reduce((s, r) => s + r.checks.length, 0);
  const passed = results.reduce((s, r) => s + r.checks.filter((c) => c.ok).length, 0);
  const sum = (k: keyof Stats) => results.reduce((s, r) => s + (r.stats[k] ?? 0), 0);
  const failed = new Map<string, string[]>();
  for (const r of results) for (const c of r.checks) if (!c.ok) (failed.get(c.name) ?? failed.set(c.name, []).get(c.name)!).push(`${r.e.name}: ${c.detail}`);
  const L: string[] = [
    "# Filiallar va ulgurji savdo bo'yicha sinov hisoboti",
    "",
    `Sana: ${todayISO()} · Har bir korxona uchun ${DAYS} kunlik operatsiyalar · Skript: \`scripts/simulate-branches.ts\` (\`npm run sim:branches\`)`,
    "",
    "Sinovdagi korxonalar o'z sexida mahsulot ishlab chiqaradi, uni ombor orqali o'z do'konlariga ko'chiradi va yirik xaridorlarga",
    "kredit limiti hamda to'lov muddati bilan ulgurji (nasiya) sotadi. Hammasi UI ishlatadigan servis qatlami orqali bajarildi:",
    "xomashyo xaridi (sexga), ishlab chiqarish, sex → ombor → do'kon ko'chirishlari, do'kon kassasiga chakana savdo, ulgurji nasiya savdo",
    "(so'm va USD da), xaridorlarning to'lov intizomi (o'z vaqtida / kechiktiradi / intizomsiz), filial xarajatlari, inkassatsiya, ish haqi.",
    "",
    `**Natija:** ${results.filter((r) => r.checks.every((c) => c.ok)).length}/${results.length} korxona barcha tekshiruvlardan o'tdi · ${passed}/${total} tekshiruv muvaffaqiyatli.`,
    "",
    `**Jami:** ${sum("retail")} chakana savdo · ${sum("wholesale")} ulgurji nasiya savdo · ${sum("wholesalePrepaid")} limit tufayli oldindan to'langan buyurtma · ${sum("limitRejected")} marta limit bo'yicha rad etildi · ${sum("transfers")} filiallararo ko'chirish · ${sum("productions")} ishlab chiqarish · ${sum("purchases")} xarid · ${sum("payments")} xaridor to'lovi · ${sum("expenses")} filial xarajati · ${sum("payrollRuns")} ish haqi vedomosti.`,
    "",
    "## Korxonalar",
    "",
    "| # | Korxona | Yo'nalish | Filiallar | Chakana | Ulgurji | Limit rad | Ko'chirish | Daromad | Sof foyda | Debitorlik | Muddati o'tgan | Tekshiruv |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...results.map((r, i) => {
      const ok = r.checks.filter((c) => c.ok).length;
      const k = r.e.branches.reduce((m, b) => ({ ...m, [b.kind]: (m[b.kind] ?? 0) + 1 }), {} as Record<string, number>);
      const br = Object.entries(k).map(([kind, n]) => `${n} ${KIND[kind]}`).join(", ");
      return `| ${i + 1} | ${r.e.name} | ${r.e.sector} | ${br} | ${r.stats.retail ?? 0} | ${r.stats.wholesale ?? 0} | ${r.stats.limitRejected ?? 0} | ${r.stats.transfers ?? 0} | ${fmt(r.totals.revenue)} | ${fmt(r.totals.net)} | ${fmt(r.totals.receivable)} | ${fmt(r.totals.overdue)} | ${ok === r.checks.length ? "✅" : "❌"} ${ok}/${r.checks.length} |`;
    }),
    "",
    "## Tekshiruvlar",
    "",
    ...[...new Set(results.flatMap((r) => r.checks.map((c) => c.name)))].map((n) => `- ${failed.has(n) ? "❌" : "✅"} ${n}${failed.has(n) ? ` — ${failed.get(n)!.length} ta korxonada xato` : ""}`),
    "",
    "## Filiallar kesimida (so'm)",
    "",
  ];
  for (const r of results) {
    L.push(`### ${r.e.name}`, "", "| Filial | Turi | Savdo tushumi | Sof foyda | Qoldiq qiymati |", "|---|---|---|---|---|");
    for (const b of r.branches) L.push(`| ${b.name} | ${KIND[b.kind]} | ${fmt(b.revenue)} | ${fmt(b.net)} | ${fmt(b.stock)} |`);
    L.push("", "| Ulgurji xaridor | Limit | Muddat | To'lov intizomi | Qarz | Muddati o'tgan |", "|---|---|---|---|---|---|");
    for (const b of r.buyers) L.push(`| ${b.name} | ${fmt(b.limit)} | ${b.term} kun | ${PAYS[b.pays]} | ${fmt(b.receivable)} | ${fmt(b.overdue)} |`);
    L.push("");
  }
  L.push(
    "## Sinovdan oldin topilgan va qo'shilgan narsalar",
    "",
    "1. **Filiallar umuman yo'q edi.** Qoldiq butun korxona uchun bitta son edi, shuning uchun bitta do'kondagi tovarni boshqa do'konda \"sotish\" mumkin edi. Endi `branches` (ishlab chiqarish / do'kon / ombor) va `branch_stock` jadvallari bor; har bir xarid, ishlab chiqarish, savdo va ombor harakati filialga bog'langan (migratsiya `0003_branches` — mavjud ma'lumot \"Asosiy ombor\"ga ko'chiriladi).",
    "2. **Filiallararo ko'chirish.** Yangi hujjat: manbada chiqim + qabulda kirim, o'rtacha tannarx bo'yicha; korxona qoldig'i va o'rtacha narx o'zgarmaydi. Teskari yo'nalishdagi bir vaqtdagi ko'chirishlar deadlock bermasligi uchun qulflar doimiy tartibda olinadi.",
    "3. **Ishlab chiqarish faqat sex/omborda.** Do'kon turidagi filialda ishlab chiqarish rad etiladi.",
    "4. **Kredit limiti va to'lov muddati.** Xaridorga limit (asosiy valyutada) va muddat qo'yiladi; limitdan oshadigan nasiya rad etiladi, to'liq oldindan to'langan buyurtma esa o'tadi. Xaridor qatori qulflanadi — bir vaqtdagi ikki savdo limitni birga oshira olmaydi.",
    "5. **Filiallar bo'yicha foyda va qarz muddati hisobotlari.** Savdo/tannarx sotgan filialga, xarajat filialga (yoki filial kassasiga), ish haqi xodim filialiga yoziladi; qatorlar yig'indisi korxona foyda-zarariga teng. Debitorlik FIFO bo'yicha muddatlarga ajratiladi (muddati kelmagan, 1–30, 31–60, 61–90, 90+ kun).",
    "6. **Boshqa korxona filiali.** Tashqi kalit boshqa tenant filiali id sini ham qabul qilardi — servis endi filial shu korxonaga tegishliligini tekshiradi.",
    "7. **Zaxira nusxa (backup) RLS bilan ishlamasdi.** `pg_dump` FORCE RLS jadvallarida xato berardi; `scripts/backup.sh` endi `--enable-row-security` va bypass bayrog'i bilan ishlaydi, tiklash buyrug'i ham yangilandi.",
    "8. **Sinov paytida topilgan xato: qarz muddati hisoboti.** Savdo paytida qisman to'langan pul FIFO bo'yicha eng eski hisob-fakturaga yozilib, muddati o'tgan qarz noto'g'ri chiqardi (Samarqand Choy: 7.03 mln o'rniga 5.92 mln). Endi savdoga bog'langan to'lov aynan shu savdoni yopadi, qolgan to'lovlar FIFO bo'yicha taqsimlanadi.",
    "",
  );
  if (failed.size) {
    L.push("## Topilgan xatolar", "");
    for (const [n, items] of failed) L.push(`### ${n}`, "", ...items.slice(0, 10).map((x) => `- ${x}`), "");
  }
  writeFileSync("docs/BRANCH_TEST_REPORT.md", L.join("\n"));
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => {});
  process.exit(1);
});
