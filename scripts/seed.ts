/**
 * Seeds plans, the super admin and (with --demo) a realistic demo company with
 * 90 days of operations. Run: npm run db:seed  |  npm run db:seed -- --demo
 */
import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { db, schema, withSystem, withTenant } from "../src/db";
import { hashPassword } from "../src/lib/auth/password";
import { DEFAULT_PLANS } from "../src/lib/services/billing";
import { createCompany } from "../src/lib/services/company";
import { createTransaction, systemCategory, type SvcCtx } from "../src/lib/services/accounting";
import { createProduction, createPurchase, createSale } from "../src/lib/services/inventory";
import { approvePayrollRun, createAdvance, createPayrollRun, payPayrollRun } from "../src/lib/services/payroll";
import { upsertRate } from "../src/lib/services/rates";
import { addDaysISO, endOfMonthISO, startOfMonthISO, todayISO } from "../src/lib/utils";

async function upsertUser(email: string, name: string, password: string, isSuperAdmin = false) {
  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (existing) return existing;
  const [u] = await db
    .insert(schema.users)
    .values({ email, name, passwordHash: await hashPassword(password), isSuperAdmin })
    .returning();
  return u!;
}

async function seedPlans() {
  await withSystem(async (tx) => {
    for (const p of DEFAULT_PLANS) {
      await tx
        .insert(schema.plans)
        .values(p)
        .onConflictDoUpdate({ target: schema.plans.code, set: { name: p.name, priceMonthly: p.priceMonthly, priceYearly: p.priceYearly, limits: p.limits, sortOrder: p.sortOrder } });
    }
  });
  console.log("✔ plans");
}

// deterministic PRNG so the demo looks the same every time
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const between = (a: number, b: number) => Math.round(a + rnd() * (b - a));
const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)]!;
/** optional demo operations are skipped when the account cannot cover them */
async function maybe(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    if (!(e instanceof Error && e.message.startsWith("finance.insufficientFunds"))) throw e;
  }
}

async function seedDemo() {
  const owner = await upsertUser("demo@korxona.uz", "Aziz Karimov", "Demo12345!");
  const accountant = await upsertUser("buxgalter@korxona.uz", "Dilnoza Rahimova", "Demo12345!");
  const existing = await withSystem((tx) =>
    tx.select().from(schema.memberships).where(and(eq(schema.memberships.userId, owner.id), eq(schema.memberships.role, "owner"))),
  );
  if (existing.length) {
    console.log("• demo company already exists — skipped");
    return;
  }

  const company = await withSystem(async (tx) => {
    const c = await createCompany(tx, { name: "Demo Mebel MChJ", ownerId: owner.id, locale: "uz", tin: "305123456" });
    await tx.insert(schema.memberships).values({ companyId: c.id, userId: accountant.id, role: "accountant" });
    return c;
  });
  const ctx: SvcCtx = { companyId: company.id, userId: owner.id, baseCurrency: "UZS" };
  const [{ id: mainBranch }] = (await withSystem((tx) => tx.select({ id: schema.branches.id }).from(schema.branches).where(eq(schema.branches.companyId, company.id)))) as [{ id: string }];
  const today = todayISO();
  const start = addDaysISO(today, -95);

  const ids = await withTenant(company.id, async (tx) => {
    const accounts = await tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, company.id));
    const cash = accounts.find((a) => a.type === "cash")!;
    const bank = accounts.find((a) => a.type === "bank")!;
    await tx.update(schema.accounts).set({ openingBalance: "60000000" }).where(eq(schema.accounts.id, cash.id));
    await tx.update(schema.accounts).set({ openingBalance: "400000000" }).where(eq(schema.accounts.id, bank.id));
    const [usd] = await tx.insert(schema.accounts).values({ companyId: company.id, name: "Valyuta hisobi (USD)", type: "bank", currency: "USD", openingBalance: "8000" }).returning();
    const [card] = await tx.insert(schema.accounts).values({ companyId: company.id, name: "Korporativ karta", type: "card", currency: "UZS", openingBalance: "15000000" }).returning();

    for (let d = start; d <= today; d = addDaysISO(d, 1)) {
      const i = (Date.parse(d) - Date.parse(start)) / 86_400_000;
      await upsertRate(tx, company.id, "USD", 12650 + Math.round(Math.sin(i / 9) * 80 + i * 1.2), d, "cbu");
      await upsertRate(tx, company.id, "EUR", 13800 + Math.round(Math.cos(i / 11) * 120 + i * 1.5), d, "cbu");
      await upsertRate(tx, company.id, "RUB", 138 + Math.round(Math.sin(i / 7) * 4), d, "cbu");
    }

    const cps = await tx
      .insert(schema.counterparties)
      .values([
        { companyId: company.id, name: "Uy Jihoz Savdo MChJ", type: "customer", phone: "+998 90 123 45 67", tin: "301234567" },
        { companyId: company.id, name: "Ofis Mebel Plus", type: "customer", phone: "+998 93 222 11 00" },
        { companyId: company.id, name: "Mehmonxona «Samarqand»", type: "customer", phone: "+998 66 233 44 55" },
        { companyId: company.id, name: "Toshkent Yog'och Kombinati", type: "supplier", phone: "+998 71 200 30 40", tin: "201112233" },
        { companyId: company.id, name: "Lak-Bo'yoq Invest", type: "supplier", phone: "+998 97 700 80 90" },
        { companyId: company.id, name: "Furnitura Market", type: "supplier" },
      ])
      .returning();
    const customers = cps.filter((c) => c.type === "customer");
    const suppliers = cps.filter((c) => c.type === "supplier");

    const raw = await tx
      .insert(schema.products)
      .values([
        { companyId: company.id, name: "Qarag'ay taxta", sku: "RM-001", kind: "raw_material", unit: "m³", minStock: "3" },
        { companyId: company.id, name: "LDSP plita 16mm", sku: "RM-002", kind: "raw_material", unit: "list", minStock: "20" },
        { companyId: company.id, name: "Lak (shaffof)", sku: "RM-003", kind: "raw_material", unit: "l", minStock: "15" },
        { companyId: company.id, name: "Furnitura to'plami", sku: "RM-004", kind: "raw_material", unit: "to'plam", minStock: "30" },
      ])
      .returning();
    const goods = await tx
      .insert(schema.products)
      .values([
        { companyId: company.id, name: "Ofis stoli «Prime»", sku: "FG-101", kind: "product", unit: "dona", salePrice: "2450000", minStock: "4" },
        { companyId: company.id, name: "Stul «Classic»", sku: "FG-102", kind: "product", unit: "dona", salePrice: "690000", minStock: "12" },
        { companyId: company.id, name: "Kiyim shkafi 3 eshikli", sku: "FG-103", kind: "product", unit: "dona", salePrice: "5900000", minStock: "2" },
        { companyId: company.id, name: "Kitob javoni", sku: "FG-104", kind: "product", unit: "dona", salePrice: "1350000", minStock: "3" },
      ])
      .returning();

    const emps = await tx
      .insert(schema.employees)
      .values([
        { companyId: company.id, fullName: "Bekzod Tursunov", position: "Ustaxona boshlig'i", salaryType: "monthly", salaryAmount: "9500000", hiredAt: "2023-03-01" },
        { companyId: company.id, fullName: "Sardor Aliyev", position: "Duradgor", salaryType: "monthly", salaryAmount: "6500000", hiredAt: "2023-06-15" },
        { companyId: company.id, fullName: "Jasur Normatov", position: "Duradgor", salaryType: "daily", salaryAmount: "260000", hiredAt: "2024-01-10" },
        { companyId: company.id, fullName: "Madina Qodirova", position: "Sotuv menejeri", salaryType: "monthly", salaryAmount: "7000000", hiredAt: "2023-09-01" },
        { companyId: company.id, fullName: "Otabek Yusupov", position: "Haydovchi", salaryType: "daily", salaryAmount: "220000", hiredAt: "2024-04-01" },
      ])
      .returning();
    return { cash, bank, usd: usd!, card: card!, customers, suppliers, raw, goods, emps };
  });

  const cat = async (name: string) =>
    withTenant(company.id, async (tx) => (await tx.select().from(schema.categories).where(and(eq(schema.categories.companyId, company.id), eq(schema.categories.name, name))))[0]?.id ?? null);
  const cats = {
    rent: await cat("Ijara"),
    util: await cat("Kommunal"),
    transport: await cat("Transport"),
    marketing: await cat("Marketing"),
    office: await cat("Xo'jalik xarajatlari"),
    tax: await cat("Soliqlar"),
    services: await cat("Xizmatlar"),
  };

  const recipes: Record<string, { idx: number; qty: number }[]> = {
    "FG-101": [{ idx: 0, qty: 0.08 }, { idx: 1, qty: 1.5 }, { idx: 2, qty: 0.6 }, { idx: 3, qty: 1 }],
    "FG-102": [{ idx: 0, qty: 0.03 }, { idx: 2, qty: 0.25 }, { idx: 3, qty: 0.5 }],
    "FG-103": [{ idx: 1, qty: 6 }, { idx: 2, qty: 1.2 }, { idx: 3, qty: 3 }],
    "FG-104": [{ idx: 1, qty: 2.5 }, { idx: 2, qty: 0.4 }, { idx: 3, qty: 1 }],
  };
  const rawPrice = [4200000, 410000, 95000, 120000];

  let n = 0;
  for (let d = start; d <= today; d = addDaysISO(d, 1)) {
    const dow = new Date(d + "T00:00:00Z").getUTCDay();
    await withTenant(company.id, async (tx) => {
      // purchases every ~10 days
      if (n % 10 === 0) {
        await createPurchase(tx, ctx, { branchId: mainBranch,
          date: d,
          counterpartyId: pick(ids.suppliers).id,
          currency: "UZS",
          items: ids.raw.map((r, i) => ({ productId: r.id, quantity: [4, 30, 30, 50][i]!, price: Math.round(rawPrice[i]! * (0.95 + rnd() * 0.1)) })),
          paidAmount: 0,
          accountId: null,
          note: null,
        }).then(async (p) => {
          const paid = Math.round(Number(p.total) * pick([1, 1, 0.6, 0.8]));
          await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.bank.id, amount: paid, counterpartyId: p.counterpartyId, source: "purchase", refType: "purchase", refId: p.id, description: `#${p.number}` }));
        });
      }
      if (dow !== 0) {
        // production most working days
        const g = pick(ids.goods);
        const qty = g.sku === "FG-102" ? between(6, 14) : g.sku === "FG-103" ? between(1, 3) : between(2, 6);
        try {
          await tx.transaction((sp) => createProduction(sp, ctx, { branchId: mainBranch,
            date: d,
            productId: g.id,
            quantity: qty,
            inputs: recipes[g.sku!]!.map((r) => ({ productId: ids.raw[r.idx]!.id, quantity: Math.round(r.qty * qty * 1000) / 1000 })),
            extraCost: 0,
            note: null,
          }));
        } catch {
          /* not enough raw materials that day */
        }
        // sales
        for (let k = 0; k < between(0, 3); k++) {
          const items = [pick(ids.goods), pick(ids.goods)]
            .filter((v, i, a) => a.findIndex((x) => x.id === v.id) === i)
            .map((p) => ({ productId: p.id, quantity: p.sku === "FG-102" ? between(2, 8) : between(1, 2), price: Number(p.salePrice) }));
          const customer = rnd() < 0.7 ? pick(ids.customers) : null;
          const total = items.reduce((s, i) => s + i.quantity * i.price, 0);
          try {
            await tx.transaction((sp) => createSale(sp, ctx, { branchId: mainBranch,
              date: d,
              counterpartyId: customer?.id ?? null,
              currency: "UZS",
              items,
              paidAmount: customer ? Math.round(total * pick([1, 1, 0.5, 0.7, 0])) : total,
              accountId: rnd() < 0.5 ? ids.cash.id : ids.bank.id,
              note: null,
            }));
          } catch {
            /* out of stock */
          }
        }
        if (rnd() < 0.35) await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.card.id, amount: between(80, 450) * 1000, categoryId: cats.transport, description: pick(["Benzin", "Yetkazib berish", "Taksi"]) }));
        if (rnd() < 0.12) await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.cash.id, amount: between(150, 900) * 1000, categoryId: cats.office, description: pick(["Kanstovarlar", "Tozalash vositalari", "Suv"]) }));
        if (rnd() < 0.1) await createTransaction(tx, ctx, { type: "income", date: d, accountId: ids.bank.id, amount: between(1, 6) * 500000, categoryId: cats.services, description: "Mebel yig'ish xizmati" });
      }
      if (d.endsWith("-05")) {
        await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.bank.id, amount: 12000000, categoryId: cats.rent, description: "Ustaxona ijarasi" }));
        await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.usd.id, amount: 350, categoryId: cats.marketing, description: "Instagram reklama" }));
      }
      if (d.endsWith("-12")) await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.bank.id, amount: between(2800, 4200) * 1000, categoryId: cats.util, description: "Elektr energiya va gaz" }));
      if (d.endsWith("-20")) await maybe(() => createTransaction(tx, ctx, { type: "expense", date: d, accountId: ids.bank.id, amount: between(9, 14) * 1000000, categoryId: cats.tax, description: "QQS va daromad solig'i" }));
      if (d.endsWith("-15")) {
        for (const e of ids.emps.slice(0, 3)) await maybe(() => createAdvance(tx, ctx, { employeeId: e.id, amount: 1500000, date: d, accountId: ids.cash.id, note: null }));
      }
      // customers settle part of their debt
      if (dow === 3 && rnd() < 0.6) {
        await createTransaction(tx, ctx, { type: "income", date: d, accountId: ids.bank.id, amount: between(3, 9) * 1000000, counterpartyId: pick(ids.customers).id, description: "Qarz to'lovi" });
      }
    });

    // monthly payroll on the last day of each finished month
    if (d === endOfMonthISO(d) && d < today) {
      await withTenant(company.id, async (tx) => {
        const run = await createPayrollRun(tx, ctx, { title: `Ish haqi ${d.slice(0, 7)}`, periodStart: startOfMonthISO(d), periodEnd: d, workingDays: 22 });
        await approvePayrollRun(tx, ctx, run.id);
        await maybe(() => payPayrollRun(tx, ctx, run.id, ids.bank.id, d));
      });
    }
    n++;
  }
  await withTenant(company.id, async (tx) => {
    const salary = await systemCategory(tx, company.id, "salary");
    if (!salary) throw new Error("salary category missing");
  });
  console.log(`✔ demo company "${company.name}" — login demo@korxona.uz / Demo12345!`);
}

async function main() {
  await seedPlans();
  const email = process.env.SUPERADMIN_EMAIL;
  const password = process.env.SUPERADMIN_PASSWORD;
  if (email && password) {
    const u = await upsertUser(email.toLowerCase(), "Super Admin", password, true);
    await db.update(schema.users).set({ isSuperAdmin: true }).where(eq(schema.users.id, u.id));
    console.log(`✔ super admin ${email}`);
  }
  if (process.argv.includes("--demo")) await seedDemo();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
