/**
 * Production-check simulation. Every manufacturer works the same way:
 *
 *   receipt → raw-material warehouse → issued to the workshop → production by recipe
 *   (materials per 1 unit) → at the end of the day the leftovers in the workshop are
 *   counted and the day is closed.
 *
 *   npm run sim:production -- [--days 45] [--only 3]
 *
 * The simulation keeps its own "physical" stock of the workshop: real consumption
 * differs from the recipe (overuse, savings, and incidents such as spillage or theft),
 * and the count at the end of the day is what is physically there. The audit checks
 * that the system finds exactly that difference, values it at average cost, books it
 * into P&L, keeps every stock chain consistent, and refuses the invalid cases.
 *
 * Writes docs/PRODUCTION_CHECK_REPORT.md. Companies belong to ishlab@korxona.uz / Test12345!.
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { db, pool, schema, withSystem, withTenant } from "../src/db";
import { hashPassword } from "../src/lib/auth/password";
import { AppError } from "../src/lib/errors";
import { createCompany } from "../src/lib/services/company";
import type { SvcCtx } from "../src/lib/services/accounting";
import { createProduction, createPurchase, createSale, createTransfer } from "../src/lib/services/inventory";
import { createProductionCheck, getRecipes, productionDayReview, setRecipe } from "../src/lib/services/production";
import { branchProfit, profitAndLoss, revenueExpenseSeries } from "../src/lib/services/reports";
import { addDaysISO, todayISO } from "../src/lib/utils";
import { ENTERPRISES, type Enterprise } from "./sim/branch-businesses";

const args = process.argv.slice(2);
const DAYS = Number(args[args.indexOf("--days") + 1] || 0) || 45;
const ONLY = args.includes("--only") ? Number(args[args.indexOf("--only") + 1]) : ENTERPRISES.length;
const CONCURRENCY = 4;
const EPS = 0.0015;

const r3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000;
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const n = (v: unknown) => Number(v ?? 0);
const isAppError = (e: unknown, key?: string) => e instanceof AppError && (!key || e.key === key);

function prng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

type Check = { name: string; ok: boolean; detail?: string };
type Incident = { day: string; material: string; qty: number; found: number };
type Result = {
  e: Enterprise; ms: number; checks: Check[];
  stats: {
    days: number; closed: number; runs: number; issues: number; purchases: number; sales: number;
    output: { name: string; unit: string; qty: number }[];
    shortage: number; saving: number; normCost: number; incidents: Incident[];
    worst: { name: string; unit: string; qty: number; cost: number } | null;
  };
};

async function getTester() {
  const email = "ishlab@korxona.uz";
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (u) return u;
  const [x] = await db.insert(schema.users).values({ email, name: "Ishlab chiqarish QA", passwordHash: await hashPassword("Test12345!") }).returning();
  return x!;
}

async function simulate(e: Enterprise, idx: number, userId: string): Promise<Result> {
  const t0 = Date.now();
  const rnd = prng(9001 + idx * 7919);
  const between = (a: number, c: number) => a + rnd() * (c - a);
  const int = (a: number, c: number) => Math.floor(between(a, c + 1));
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail: ok ? undefined : detail });

  const company = await withSystem((tx) => createCompany(tx, { name: `${e.name} (nazorat)`, ownerId: userId, locale: "uz", baseCurrency: e.base }));
  const cid = company.id;
  const ctx: SvcCtx = { companyId: cid, userId, baseCurrency: e.base };
  const today = todayISO();
  // the simulated days end yesterday; today is used for the race and negative tests
  const last = addDaysISO(today, -1);
  const start = addDaysISO(last, -(DAYS - 1));

  // ───────────── master data: warehouse + workshop, raw materials, recipes ─────────────
  const setup = await withTenant(cid, async (tx) => {
    const [main] = await tx.select().from(schema.branches).where(eq(schema.branches.companyId, cid));
    await tx.update(schema.branches).set({ name: "Xomashyo va tayyor mahsulot ombori", kind: "warehouse" }).where(eq(schema.branches.id, main!.id));
    const sexName = e.branches.find((b) => b.kind === "production")!.name;
    const [sex] = await tx.insert(schema.branches).values({ companyId: cid, name: sexName, kind: "production" }).returning();
    const [shop] = await tx.insert(schema.branches).values({ companyId: cid, name: "Firma do'koni", kind: "trade" }).returning();
    const [bank] = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, cid)).then((a) => a.filter((x) => x.type === "bank"));
    await tx.update(schema.accounts).set({ openingBalance: "900000000000" }).where(eq(schema.accounts.id, bank!.id));
    const raw = await tx.insert(schema.products).values(e.raw.map(([name, unit], i) => ({ companyId: cid, name, unit, kind: "raw_material" as const, sku: `RM-${i + 1}` }))).returning();
    const goods = await tx.insert(schema.products).values(e.products.map((p, i) => ({ companyId: cid, name: p.name, unit: p.unit, kind: "product" as const, sku: `FG-${i + 1}`, salePrice: String(p.price) }))).returning();
    const [supplier] = await tx.insert(schema.counterparties).values({ companyId: cid, name: `${e.sector} — ta'minotchi`, type: "supplier" }).returning();
    const [buyer] = await tx.insert(schema.counterparties).values({ companyId: cid, name: e.buyers[0]!.name, type: "customer" }).returning();
    // recipes through the service, exactly as the products page saves them
    for (const [i, p] of e.products.entries()) {
      await setRecipe(tx, ctx, goods[i]!.id, p.recipe.map(([ri, q]) => ({ materialId: raw[ri]!.id, quantity: q })));
    }
    return { warehouse: { ...main!, kind: "warehouse" as const }, sex: sex!, shop: shop!, bank: bank!, raw, goods, supplier: supplier!, buyer: buyer! };
  });
  const { warehouse, sex, shop, bank, raw, goods } = setup;
  const rawName = new Map(raw.map((r, i) => [r.id, { name: r.name, unit: r.unit, cost: e.raw[i]![2] }]));

  const recipes = await withTenant(cid, (tx) => getRecipes(tx, cid));
  check(
    "Retseptlar to'g'ri saqlandi (1 dona uchun xomashyo)",
    e.products.every((p, i) => {
      const got = recipes.get(goods[i]!.id) ?? [];
      return got.length === p.recipe.length && p.recipe.every(([ri, q]) => got.some((g) => g.materialId === raw[ri]!.id && Math.abs(g.quantity - q) < 1e-9));
    }),
  );

  // ───────────── the simulation's own truth ─────────────
  const physical = new Map<string, number>(); // what is really in the workshop
  const book = new Map<string, number>(); // what the books should say (independent of the system)
  const get = (m: Map<string, number>, k: string) => m.get(k) ?? 0;
  const stats: Result["stats"] = { days: 0, closed: 0, runs: 0, issues: 0, purchases: 0, sales: 0, output: [], shortage: 0, saving: 0, normCost: 0, incidents: [], worst: null };
  const outputQty = new Map<string, number>();
  const lineErrors: string[] = [];
  const reviewErrors: string[] = [];
  const costErrors: string[] = [];
  let expectedLoss = 0;
  const lossByMaterial = new Map<string, { qty: number; cost: number }>();
  const SKIP = 9; // one day is deliberately left open: its difference must roll into the next check
  let skippedDay = "";
  let overrideDay = "";

  const dailyNeed = new Map<string, number>();
  for (const p of e.products) {
    for (const [ri, q] of p.recipe) dailyNeed.set(raw[ri]!.id, get(dailyNeed, raw[ri]!.id) + q * (p.make[0] + p.make[1]) / 2);
  }
  let worked = 0;

  let day = start;
  for (let d = 0; d < DAYS; d++, day = addDaysISO(day, 1)) {
    if (new Date(day + "T00:00:00Z").getUTCDay() === 0) continue; // Sunday off
    stats.days++;
    worked++;
    const plan = e.products.map((p, i) => ({ i, qty: p.unit === "dona" || p.unit === "juft" ? int(p.make[0], p.make[1]) : r3(between(p.make[0], p.make[1])) }));
    const need = new Map<string, number>();
    for (const pl of plan) for (const [ri, q] of e.products[pl.i]!.recipe) need.set(raw[ri]!.id, get(need, raw[ri]!.id) + r3(q * pl.qty));

    await withTenant(cid, async (tx) => {
      // 1. receipts go to the warehouse (supplier delivery when it runs low)
      const whStock = await tx.execute<{ product_id: string; quantity: string }>(sql`select product_id, quantity from branch_stock where branch_id = ${warehouse.id}`);
      const wh = new Map(whStock.rows.map((x) => [x.product_id, n(x.quantity)]));
      const buy = raw.filter((r) => get(wh, r.id) < get(dailyNeed, r.id) * 4).map((r) => ({ productId: r.id, quantity: r3(get(dailyNeed, r.id) * 12 + 1), price: rawName.get(r.id)!.cost }));
      if (buy.length) {
        const total = r2(buy.reduce((s, b) => s + b.quantity * b.price, 0));
        await createPurchase(tx, ctx, { date: day, branchId: warehouse.id, counterpartyId: setup.supplier.id, currency: e.base, items: buy, paidAmount: total, accountId: bank.id, note: null });
        stats.purchases++;
      }

      // 2. the workshop takes raw materials from the warehouse: today's need + a buffer, minus what is left
      const issue = [...need.entries()]
        .map(([id, q]) => ({ productId: id, quantity: r3(Math.max(0, q * between(1.04, 1.12) - get(book, id))) }))
        .filter((x) => x.quantity > 0.0005);
      if (issue.length) {
        await createTransfer(tx, ctx, { date: day, fromBranchId: warehouse.id, toBranchId: sex.id, items: issue, note: "Xomashyo berish" });
        stats.issues++;
        for (const x of issue) {
          physical.set(x.productId, r3(get(physical, x.productId) + x.quantity));
          book.set(x.productId, r3(get(book, x.productId) + x.quantity));
        }
      }

      // 3. production by recipe (no materials entered → the system consumes the norm)
      const consumed = new Map<string, number>();
      for (const pl of plan) {
        const g = goods[pl.i]!;
        // once, the foreman enters the materials by hand with 5 % more flour than the recipe
        const manual = worked === 12 && pl.i === 0;
        const inputs = manual
          ? e.products[pl.i]!.recipe.map(([ri, q], k) => ({ productId: raw[ri]!.id, quantity: r3(q * pl.qty * (k === 0 ? 1.05 : 1)) }))
          : [];
        if (manual) overrideDay = day;
        const { production } = await createProduction(tx, ctx, { date: day, branchId: sex.id, productId: g.id, quantity: pl.qty, inputs, extraCost: 0, note: null });
        stats.runs++;
        outputQty.set(g.id, get(outputQty, g.id) + pl.qty);
        const lines = await tx.select().from(schema.productionInputs).where(eq(schema.productionInputs.productionId, production.id));
        const expected = inputs.length ? inputs : e.products[pl.i]!.recipe.map(([ri, q]) => ({ productId: raw[ri]!.id, quantity: r3(q * pl.qty) }));
        for (const x of expected) {
          const l = lines.find((y) => y.productId === x.productId);
          if (!l || Math.abs(n(l.quantity) - x.quantity) > 0.0005) lineErrors.push(`${day} ${g.name}: ${rawName.get(x.productId)!.name} ${l?.quantity} ≠ ${x.quantity}`);
          consumed.set(x.productId, r3(get(consumed, x.productId) + x.quantity));
        }
        const sum = r2(lines.reduce((s, l) => s + n(l.totalCost), 0));
        const [saved] = await tx.select().from(schema.productions).where(eq(schema.productions.id, production.id));
        if (Math.abs(sum - n(saved!.totalCost)) > 0.011) costErrors.push(`${day} ${g.name}: inputs ${sum} ≠ cost ${saved!.totalCost}`);
        stats.normCost += sum;
      }
      for (const [id, q] of consumed) book.set(id, r3(get(book, id) - q));

      // 4. what really happened in the workshop: overuse / saving, sometimes an incident
      const incident = rnd() < 0.06 ? [...consumed.keys()][int(0, consumed.size - 1)] : undefined;
      for (const [id, q] of consumed) {
        const available = get(physical, id);
        let actual = r3(q * (1 + between(-0.012, 0.03)));
        let lost = 0;
        if (id === incident) {
          lost = r3(Math.max(0.001, q * between(0.06, 0.2)));
          actual = r3(actual + lost);
        }
        if (actual > available) {
          lost = r3(Math.max(0, lost - (actual - available))); // cannot lose more than is there
          actual = available;
        }
        physical.set(id, r3(available - actual));
        if (lost > 0) stats.incidents.push({ day, material: rawName.get(id)!.name, qty: lost, found: 0 });
      }

      // 5. finished goods go back to the warehouse, and are sold from there
      const out = plan.map((pl) => ({ productId: goods[pl.i]!.id, quantity: pl.qty }));
      await createTransfer(tx, ctx, { date: day, fromBranchId: sex.id, toBranchId: warehouse.id, items: out, note: "Tayyor mahsulot" });
      const items = plan.map((pl) => {
        const p = e.products[pl.i]!;
        const q = p.unit === "dona" || p.unit === "juft" ? Math.floor(pl.qty * 0.9) : r3(pl.qty * 0.9);
        return { productId: goods[pl.i]!.id, quantity: q, price: Math.round(p.price * (1 - p.disc)) };
      }).filter((x) => x.quantity > 0);
      const total = r2(items.reduce((s, x) => s + x.quantity * x.price, 0));
      await createSale(tx, ctx, { date: day, branchId: warehouse.id, counterpartyId: setup.buyer.id, currency: e.base, items, paidAmount: total, accountId: bank.id, note: null });
      stats.sales++;
    });

    // 6. end of the day: count the workshop and close the day (one day is skipped on purpose)
    if (worked === SKIP) {
      skippedDay = day;
      continue;
    }
    const counts = [...physical.entries()].map(([productId, counted]) => ({ productId, counted }));
    const review = await withTenant(cid, (tx) => productionDayReview(tx, ctx, sex.id, day));
    // what the end-of-day screen shows must agree with the simulation
    for (const row of review.rows) {
      if (Math.abs(row.book - get(book, row.productId)) > EPS) reviewErrors.push(`${day} ${row.name}: book ${row.book} ≠ ${get(book, row.productId)}`);
      if (Math.abs(row.opening + row.received - row.consumed - row.otherOut - row.book) > EPS) reviewErrors.push(`${day} ${row.name}: opening+issued−consumed ≠ book`);
      if (day !== overrideDay && Math.abs(row.consumed - row.norm) > EPS) reviewErrors.push(`${day} ${row.name}: consumed ${row.consumed} ≠ norm ${row.norm}`);
    }
    const doc = await withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: sex.id, date: day, counts, note: null }));
    stats.closed++;
    const items = await withTenant(cid, (tx) => tx.select().from(schema.productionCheckItems).where(eq(schema.productionCheckItems.checkId, doc.id)));
    let sum = 0;
    for (const it of items) {
      const want = r3(get(physical, it.productId) - get(book, it.productId));
      if (Math.abs(n(it.difference) - want) > EPS) lineErrors.push(`${day} ${rawName.get(it.productId)?.name}: farq ${it.difference} ≠ ${want}`);
      if (Math.abs(n(it.counted) - get(physical, it.productId)) > EPS) lineErrors.push(`${day} ${rawName.get(it.productId)?.name}: sanaldi ${it.counted} ≠ ${get(physical, it.productId)}`);
      if (Math.abs(r2(n(it.difference) * n(it.unitCost)) - n(it.varianceCost)) > 0.011) costErrors.push(`${day}: ${it.difference} × ${it.unitCost} ≠ ${it.varianceCost}`);
      sum += n(it.varianceCost);
      const v = n(it.varianceCost);
      if (v < 0) stats.shortage += v; else stats.saving += v;
      const lm = lossByMaterial.get(it.productId) ?? { qty: 0, cost: 0 };
      lossByMaterial.set(it.productId, { qty: lm.qty + n(it.difference), cost: lm.cost + v });
      for (const inc of stats.incidents) if (inc.day === day && inc.material === rawName.get(it.productId)?.name) inc.found = -n(it.difference);
    }
    if (Math.abs(r2(sum) - n(doc.varianceCost)) > 0.011) costErrors.push(`${day}: header ${doc.varianceCost} ≠ Σ ${r2(sum)}`);
    expectedLoss -= n(doc.varianceCost);
    // after closing, the books equal the count
    for (const [id, v] of physical) book.set(id, v);
  }

  check("Har bir ishlab chiqarishda xomashyo retsept × miqdor bo'yicha (qo'lda kiritilganda — kiritilgancha) hisobdan chiqdi", !lineErrors.some((x) => !x.includes("farq") && !x.includes("sanaldi")), lineErrors.slice(0, 3).join("; "));
  check("Kunlik nazorat ekrani: kun boshi + berildi − sarflandi = qolishi kerak, sarf = retsept normasi", reviewErrors.length === 0, reviewErrors.slice(0, 3).join("; "));
  check("Har bir kun va xomashyo bo'yicha farq = sanalgan − qolishi kerak (simulyatsiyaning mustaqil hisobi bilan aynan)", !lineErrors.some((x) => x.includes("farq") || x.includes("sanaldi")), lineErrors.filter((x) => x.includes("farq") || x.includes("sanaldi")).slice(0, 3).join("; "));
  check("Farq summasi = farq × o'rtacha tannarx; hujjat jami = qatorlar yig'indisi; partiya tannarxi = xomashyo yig'indisi", costErrors.length === 0, costErrors.slice(0, 3).join("; "));
  check(
    "Har bir hodisa (to'kilish/o'g'irlik) shu kunning nazoratida kamomad sifatida chiqdi",
    stats.incidents.filter((i) => i.day !== skippedDay).every((i) => i.found >= i.qty * 0.7),
    stats.incidents.filter((i) => i.found < i.qty * 0.7).map((i) => `${i.day} ${i.material} ${i.qty}/${i.found}`).join("; "),
  );

  // ───────────── stock, P&L and chain invariants ─────────────
  await withTenant(cid, async (tx) => {
    const bs = await tx.execute<{ product_id: string; quantity: string }>(sql`select product_id, quantity from branch_stock where branch_id = ${sex.id}`);
    const live = new Map(bs.rows.map((x) => [x.product_id, n(x.quantity)]));
    const bad = raw.filter((r) => Math.abs(get(live, r.id) - get(physical, r.id)) > EPS);
    check("Yakunda sexdagi xomashyo qoldig'i = haqiqiy (sanalgan) qoldiq", bad.length === 0, bad.map((r) => `${r.name}: ${get(live, r.id)} ≠ ${get(physical, r.id)}`).join("; "));

    const chain = await tx.execute<{ n: string }>(sql`
      select count(*) n from (
        select branch_balance_after, lag(branch_balance_after) over w prev, type, quantity, row_number() over w rn
        from stock_movements where company_id = ${cid} window w as (partition by branch_id, product_id order by seq)) x
      where rn > 1 and abs(branch_balance_after - (prev + case when type='in' then quantity else -quantity end)) > 0.0005`);
    check("Har bir filial × tovar bo'yicha harakatlar zanjiri izchil (nazorat yozuvlari ham)", n(chain.rows[0]!.n) === 0, `${chain.rows[0]!.n} uzilish`);
    const sums = await tx.execute<{ n: string }>(sql`
      select count(*) n from branch_stock bs
      where abs(bs.quantity - coalesce((select sum(case when type='in' then quantity else -quantity end) from stock_movements m
                                        where m.branch_id = bs.branch_id and m.product_id = bs.product_id), 0)) > 0.0005
         or bs.quantity < 0`);
    const company = await tx.execute<{ n: string }>(sql`
      select count(*) n from products p where p.company_id = ${cid}
        and abs(p.quantity - coalesce((select sum(quantity) from branch_stock where product_id = p.id), 0)) > 0.0005`);
    check("Filial qoldig'i = harakatlar yig'indisi, manfiy emas; filiallar yig'indisi = korxona qoldig'i", n(sums.rows[0]!.n) === 0 && n(company.rows[0]!.n) === 0, `${sums.rows[0]!.n} / ${company.rows[0]!.n}`);

    const pnl = await profitAndLoss(tx, cid, { from: start, to: last });
    check("Foyda-zararda ishlab chiqarish yo'qotishi = nazoratlar farqi yig'indisi", Math.abs(pnl.productionLoss - r2(expectedLoss)) < 0.02, `${pnl.productionLoss} ≠ ${r2(expectedLoss)}`);
    check(
      "Sof foyda = daromad − tannarx − yo'qotish − xarajatlar",
      Math.abs(pnl.netProfit - r2(pnl.revenue - pnl.cogs - pnl.productionLoss - pnl.opex - pnl.payroll)) < 0.02,
      `${pnl.netProfit}`,
    );
    const rows = await branchProfit(tx, cid, { from: start, to: last });
    const sexRow = rows.find((x) => x.branchId === sex.id)!;
    check(
      "Filiallar foydasi yig'indisi = korxona foydasi; yo'qotish sex filialiga yozilgan",
      Math.abs(rows.reduce((s, x) => s + x.netProfit, 0) - pnl.netProfit) < 0.05 && Math.abs(sexRow.productionLoss - pnl.productionLoss) < 0.02,
      `${r2(rows.reduce((s, x) => s + x.netProfit, 0))} vs ${pnl.netProfit}; sex ${sexRow.productionLoss}`,
    );
    const series = await revenueExpenseSeries(tx, cid, { from: start, to: last }, "day");
    const exp = r2(series.reduce((s, x) => s + x.expenses, 0));
    check("Grafikdagi kunlik xarajatlar yig'indisi = foyda-zarar xarajatlari (yo'qotish bilan)", Math.abs(exp - pnl.expenses) < 0.05, `${exp} ≠ ${pnl.expenses}`);

    // the day left open: its difference rolled into the next check, nothing was lost
    const next = await tx.execute<{ date: string; opening: string; book: string }>(sql`
      select c.date::text, sum(i.opening) opening, sum(i.book) book from production_checks c join production_check_items i on i.check_id = c.id
      where c.company_id = ${cid} and c.date > ${skippedDay} group by c.date order by c.date limit 1`);
    const hasOpen = await tx.execute<{ n: string }>(sql`select count(*) n from production_checks where company_id = ${cid} and date = ${skippedDay}`);
    check(
      "Yopilmay qolgan kun: farq keyingi kun nazoratiga to'liq o'tdi (jami farq bo'yicha hech narsa yo'qolmadi)",
      n(hasOpen.rows[0]!.n) === 0 && next.rows.length === 1 && Math.abs(pnl.productionLoss - r2(expectedLoss)) < 0.02,
      skippedDay,
    );
  });

  // ───────────── negative tests (today) ─────────────
  const countChecks = () => withTenant(cid, async (tx) => n((await tx.execute<{ n: string }>(sql`select count(*) n from production_checks where company_id = ${cid}`)).rows[0]!.n));
  const expectError = async (name: string, key: string, fn: () => Promise<unknown>) => {
    const before = await countChecks();
    let err: unknown = null;
    try {
      await fn();
    } catch (x) {
      err = x;
    }
    const after = await countChecks();
    check(name, isAppError(err, key) && before === after, err instanceof AppError ? err.key : String(err));
  };
  const counts = [...physical.entries()].map(([productId, counted]) => ({ productId, counted }));
  await expectError("Yopilgan kunni qayta yopib bo'lmaydi", "production.checkExists", () =>
    withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: sex.id, date: last, counts, note: null })));
  await expectError("Keyingi sanada harakat bor kunni yopib bo'lmaydi (kunlar ketma-ket yopiladi)", "production.checkLater", () =>
    withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: sex.id, date: skippedDay, counts, note: null })));
  await expectError("Do'konda ishlab chiqarish nazorati qilinmaydi", "branches.wrongKind", () =>
    withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: shop.id, date: today, counts: [], note: null })));
  await expectError("Faoliyat bo'lmagan kunni yopib bo'lmaydi", "production.noActivity", async () => {
    const [empty] = await withTenant(cid, (tx) => tx.insert(schema.branches).values({ companyId: cid, name: "Zaxira sex", kind: "production" }).returning());
    return withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: empty!.id, date: today, counts: [], note: null }));
  });
  await expectError("Tayyor mahsulotni xomashyo sifatida sanab bo'lmaydi", "production.notMaterial", () =>
    withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: sex.id, date: today, counts: [{ productId: goods[0]!.id, counted: 1 }], note: null })));

  const prodCount = () => withTenant(cid, async (tx) => n((await tx.execute<{ n: string }>(sql`select count(*) n from productions where company_id = ${cid}`)).rows[0]!.n));
  const expectProdError = async (name: string, key: string, fn: () => Promise<unknown>) => {
    const before = await prodCount();
    let err: unknown = null;
    try {
      await fn();
    } catch (x) {
      err = x;
    }
    check(name, isAppError(err, key) && before === (await prodCount()), err instanceof AppError ? err.key : String(err));
  };
  // a product with no recipe, produced with no materials
  const [plain] = await withTenant(cid, (tx) => tx.insert(schema.products).values({ companyId: cid, name: "Retseptsiz mahsulot", unit: "dona", kind: "product" }).returning());
  await expectProdError("Retsepti yo'q mahsulot xomashyosiz ishlab chiqarilmaydi", "production.noRecipe", () =>
    withTenant(cid, (tx) => createProduction(tx, ctx, { date: today, branchId: sex.id, productId: plain!.id, quantity: 5, inputs: [], extraCost: 0, note: null })));
  // the workshop holds nothing yet today: a run far beyond its stock must fail and write nothing
  await expectProdError("Sexga berilmagan xomashyo bilan ishlab chiqarib bo'lmaydi (ombordagisi hisobga olinmaydi)", "inventory.insufficientStock", () =>
    withTenant(cid, (tx) => createProduction(tx, ctx, { date: today, branchId: sex.id, productId: goods[0]!.id, quantity: e.products[0]!.make[1] * 50, inputs: [], extraCost: 0, note: null })));
  let recipeErr: unknown = null;
  try {
    await withTenant(cid, (tx) => setRecipe(tx, ctx, raw[0]!.id, [{ materialId: raw[1]!.id, quantity: 1 }]));
  } catch (x) {
    recipeErr = x;
  }
  let selfErr: unknown = null;
  try {
    await withTenant(cid, (tx) => setRecipe(tx, ctx, goods[0]!.id, [{ materialId: goods[0]!.id, quantity: 1 }]));
  } catch (x) {
    selfErr = x;
  }
  check("Retsept faqat tayyor mahsulotga qo'yiladi; mahsulot o'zining xomashyosi bo'lolmaydi", isAppError(recipeErr, "production.recipeForProduct") && isAppError(selfErr, "errors.validation"));

  // ───────────── race: a late issue arrives while the day is being closed ─────────────
  {
    const m0 = raw[e.products[0]!.recipe[0]![0]]!.id;
    const q0 = r3(e.products[0]!.recipe[0]![1] * e.products[0]!.make[0] * 1.2);
    const issueAll = e.products[0]!.recipe.map(([ri, qq]) => ({ productId: raw[ri]!.id, quantity: ri === e.products[0]!.recipe[0]![0] ? q0 : r3(qq * e.products[0]!.make[0] * 1.2) }));
    await withTenant(cid, (tx) => createTransfer(tx, ctx, { date: today, fromBranchId: warehouse.id, toBranchId: sex.id, items: issueAll, note: null }));
    await withTenant(cid, (tx) => createProduction(tx, ctx, { date: today, branchId: sex.id, productId: goods[0]!.id, quantity: e.products[0]!.make[0], inputs: [], extraCost: 0, note: null }));
    const before = await withTenant(cid, (tx) => productionDayReview(tx, ctx, sex.id, today));
    const late = 7;
    const results = await Promise.allSettled([
      withTenant(cid, (tx) => createProductionCheck(tx, ctx, { branchId: sex.id, date: today, counts: before.rows.map((x) => ({ productId: x.productId, counted: x.book })), note: null })),
      withTenant(cid, (tx) => createTransfer(tx, ctx, { date: today, fromBranchId: warehouse.id, toBranchId: sex.id, items: [{ productId: m0, quantity: late }], note: "kechikkan berish" })),
    ]);
    const ok = results.every((x) => x.status === "fulfilled");
    const after = await withTenant(cid, async (tx) => {
      const bq = n((await tx.execute<{ q: string }>(sql`select quantity q from branch_stock where branch_id = ${sex.id} and product_id = ${m0}`)).rows[0]?.q);
      const chain = n((await tx.execute<{ n: string }>(sql`
        select count(*) n from (select branch_balance_after, lag(branch_balance_after) over w prev, type, quantity, row_number() over w rn
          from stock_movements where branch_id = ${sex.id} and product_id = ${m0} window w as (order by seq)) x
        where rn > 1 and abs(branch_balance_after - (prev + case when type='in' then quantity else -quantity end)) > 0.0005`)).rows[0]!.n);
      return { bq, chain };
    });
    const book0 = before.rows.find((x) => x.productId === m0)!.book;
    // either order is valid; the books must match exactly one of them
    // check first: the late issue is added on top of the count; issue first: it was not counted, so it is a shortage
    const fine = Math.abs(after.bq - (book0 + late)) < EPS || Math.abs(after.bq - book0) < EPS;
    check("Kun yopilayotganda kelgan berish bilan poyga: ikkalasi ham bajarildi, deadlock yo'q, qoldiq va zanjir to'g'ri", ok && after.chain === 0 && fine,
      results.map((x) => (x.status === "rejected" ? String((x.reason as Error)?.message ?? x.reason) : "ok")).join(", ") + ` bq=${after.bq} book=${book0}`);
  }

  // ───────────── tenant isolation ─────────────
  {
    const others = await withSystem((tx) => tx.execute<{ id: string }>(sql`select id from companies where id <> ${cid} limit 1`));
    const other = others.rows[0]?.id;
    if (other) {
      const seen = await withTenant(other, async (tx) => ({
        checks: n((await tx.execute<{ n: string }>(sql`select count(*) n from production_checks where company_id = ${cid}`)).rows[0]!.n),
        items: n((await tx.execute<{ n: string }>(sql`select count(*) n from production_check_items where company_id = ${cid}`)).rows[0]!.n),
        recipes: n((await tx.execute<{ n: string }>(sql`select count(*) n from product_recipes where company_id = ${cid}`)).rows[0]!.n),
      }));
      let foreign: unknown = null;
      try {
        await withTenant(other, (tx) => createProductionCheck(tx, { ...ctx, companyId: other }, { branchId: sex.id, date: today, counts: [], note: null }));
      } catch (x) {
        foreign = x;
      }
      check("Boshqa korxona retsept va nazoratlarni ko'rmaydi, boshqa korxona sexini yopolmaydi (RLS)", seen.checks + seen.items + seen.recipes === 0 && isAppError(foreign, "branches.unavailable"), JSON.stringify(seen));
    }
  }

  stats.output = goods.map((g) => ({ name: g.name, unit: g.unit, qty: r3(get(outputQty, g.id)) }));
  let worst: Result["stats"]["worst"] = null;
  for (const [id, v] of lossByMaterial) if (!worst || v.cost < worst.cost) worst = { name: rawName.get(id)!.name, unit: rawName.get(id)!.unit, qty: r3(v.qty), cost: r2(v.cost) };
  stats.worst = worst;
  return { e, ms: Date.now() - t0, checks, stats };
}

const fmt = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e9 ? `${(a / 1e9).toFixed(2)} mlrd` : a >= 1e6 ? `${(a / 1e6).toFixed(1)} mln` : a >= 1e3 ? `${Math.round(a / 1e3)} ming` : `${Math.round(a)}`;
  return v < 0 ? `−${s}` : s;
};
const q = (v: number) => v.toLocaleString("ru-RU", { maximumFractionDigits: 3 });

async function main() {
  const user = await getTester();
  // previous runs of this tester are removed so the report is about this run only
  await withSystem(async (tx) => {
    const own = await tx.execute<{ id: string }>(sql`select company_id id from memberships where user_id = ${user.id}`);
    for (const c of own.rows) await tx.delete(schema.companies).where(eq(schema.companies.id, c.id));
  });
  const list = ENTERPRISES.slice(0, ONLY);
  const results: Result[] = [];
  const failed = new Map<string, string[]>();
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < list.length) {
        const i = next++;
        const e = list[i]!;
        try {
          const r = await simulate(e, i, user.id);
          results.push(r);
          const bad = r.checks.filter((c) => !c.ok);
          if (bad.length) failed.set(e.name, bad.map((c) => `${c.name} — ${c.detail ?? ""}`));
          console.log(`${bad.length ? "✗" : "✓"} ${String(i + 1).padStart(2)}. ${e.name} — ${r.checks.length - bad.length}/${r.checks.length} ok, ${(r.ms / 1000).toFixed(1)}s`);
          for (const b of bad) console.log(`     ✗ ${b.name}: ${b.detail ?? ""}`);
        } catch (err) {
          failed.set(e.name, [`crash: ${err instanceof Error ? err.stack : String(err)}`]);
          console.log(`✗ ${String(i + 1).padStart(2)}. ${e.name} — crash: ${err instanceof Error ? err.message : err}`);
        }
      }
    }),
  );
  results.sort((a, b) => list.indexOf(a.e) - list.indexOf(b.e));
  const total = results.reduce((s, r) => s + r.checks.length, 0);
  const okCount = results.reduce((s, r) => s + r.checks.filter((c) => c.ok).length, 0);
  const passed = results.filter((r) => r.checks.every((c) => c.ok)).length;
  const sum = (f: (r: Result) => number) => results.reduce((s, r) => s + f(r), 0);
  const incidents = results.flatMap((r) => r.stats.incidents);

  const L: string[] = [
    "# Ishlab chiqarish: retsept va kunlik nazorat bo'yicha sinov hisoboti",
    "",
    `Sana: ${todayISO()} · Har bir korxona uchun ${DAYS} kun (yakshanba dam olish) · Skript: \`scripts/simulate-production.ts\` (\`npm run sim:production\`)`,
    "",
    "Sinovdagi jarayon: **kirim omborga tushadi → sex ombordan xomashyo oladi → 1 dona mahsulot uchun retsept (norma) bo'yicha ishlab chiqaradi → kun yakunida sexdagi qoldiq sanalib, kun yopiladi.**",
    "Simulyatsiya sexdagi haqiqiy qoldiqni o'zi alohida yuritadi: haqiqiy sarf retseptdan farq qiladi (−1,2% tejashdan +3% ortiqcha sarfgacha), ba'zi kunlari esa hodisa bo'ladi (bitta xomashyodan 6–20% to'kilish yoki o'g'irlik).",
    "Kun yakunida sanalgan qoldiq kiritiladi va tizim topgan farq simulyatsiyaning mustaqil hisobi bilan solishtiriladi.",
    "",
    `**Natija:** ${passed}/${results.length} korxona barcha tekshiruvlardan o'tdi · ${okCount}/${total} tekshiruv muvaffaqiyatli.`,
    "",
    `**Jami:** ${sum((r) => r.stats.runs)} ishlab chiqarish partiyasi · ${sum((r) => r.stats.issues)} marta xomashyo berildi · ${sum((r) => r.stats.closed)} kun yopildi · ${sum((r) => r.stats.purchases)} kirim · ${incidents.length} hodisa (${incidents.filter((i) => i.found >= i.qty * 0.7).length} tasi o'sha kuni aniqlandi) · ortiqcha sarf/kamomad ${fmt(sum((r) => r.stats.shortage))} · tejash ${fmt(sum((r) => r.stats.saving))} so'm.`,
    "",
    "## Korxonalar",
    "",
    "| # | Korxona | Partiya | Yopilgan kun | Xomashyo sarfi (norma) | Kamomad | Tejash | Eng ko'p yo'qotish | Hodisalar | Tekshiruv |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...results.map((r, i) => {
      const bad = r.checks.filter((c) => !c.ok).length;
      const w = r.stats.worst;
      return `| ${i + 1} | ${r.e.name} | ${r.stats.runs} | ${r.stats.closed} | ${fmt(r.stats.normCost)} | ${fmt(r.stats.shortage)} | ${fmt(r.stats.saving)} | ${w && w.cost < 0 ? `${w.name}: ${q(w.qty)} ${w.unit} (${fmt(w.cost)})` : "—"} | ${r.stats.incidents.length} | ${bad ? "❌" : "✅"} ${r.checks.length - bad}/${r.checks.length} |`;
    }),
    "",
    "## Tekshiruvlar",
    "",
    ...(results[0]?.checks ?? []).map((c) => `- ${results.every((r) => r.checks.find((x) => x.name === c.name)?.ok) ? "✅" : "❌"} ${c.name}`),
    "",
    "## Aniqlangan hodisalar (namuna)",
    "",
    "| Korxona | Kun | Xomashyo | Yo'qolgan (simulyatsiya) | Nazoratdagi kamomad |",
    "|---|---|---|---|---|",
    ...results.flatMap((r) => r.stats.incidents.slice(0, 2).map((i) => `| ${r.e.name} | ${i.day} | ${i.material} | ${q(i.qty)} | ${i.found ? q(i.found) : "kun yopilmagan — keyingi kunga o'tdi"} |`)),
    "",
    "Nazoratdagi kamomad hodisadan biroz katta yoki kichik bo'lishi tabiiy: unga o'sha kungi odatdagi ortiqcha sarf yoki tejash ham qo'shiladi.",
    "",
    "## Ishlab chiqarilgan mahsulot",
    "",
    ...results.map((r) => `- **${r.e.name}:** ${r.stats.output.map((o) => `${o.name} ${q(o.qty)} ${o.unit}`).join(", ")}`),
    "",
  ];
  if (failed.size) {
    L.push("## Topilgan xatolar", "");
    for (const [name, items] of failed) L.push(`### ${name}`, "", ...items.slice(0, 10).map((x) => `- ${x}`), "");
  }
  writeFileSync("docs/PRODUCTION_CHECK_REPORT.md", L.join("\n"));
  console.log(`\n${passed}/${results.length} enterprises passed every check.`);
  await pool.end();
  process.exit(failed.size ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await pool.end().catch(() => {});
  process.exit(1);
});
