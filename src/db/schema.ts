/**
 * Korxona — database schema (PostgreSQL, Drizzle ORM).
 *
 * Tenancy model: every business table carries `company_id`. Row Level Security
 * policies (see drizzle/rls.sql) restrict rows to `current_setting('app.company_id')`.
 * Global tables: users, sessions, plans.
 *
 * Money: numeric(18,2); quantities numeric(18,3); exchange rates numeric(24,12) (so 1 UZS in USD keeps 8 significant digits).
 * `amount_base` columns store the value converted to the company's base currency
 * at the moment of the operation so that reports never need historical rate lookups.
 */
import {
  pgTable,
  pgEnum,
  uuid,
  bigserial,
  text,
  varchar,
  timestamp,
  boolean,
  integer,
  numeric,
  jsonb,
  date,
  uniqueIndex,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const companyId = () =>
  uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const money = (name: string) => numeric(name, { precision: 18, scale: 2 });
const qty = (name: string) => numeric(name, { precision: 18, scale: 3 });
const rate = (name: string) => numeric(name, { precision: 24, scale: 12 });

// ───────────────────────────── Enums ─────────────────────────────
export const roleEnum = pgEnum("member_role", ["owner", "admin", "accountant", "manager", "employee"]);
export const subStatusEnum = pgEnum("subscription_status", ["trialing", "active", "past_due", "canceled", "expired"]);
export const billingCycleEnum = pgEnum("billing_cycle", ["monthly", "yearly"]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "paid", "failed", "refunded"]);
export const accountTypeEnum = pgEnum("account_type", ["cash", "bank", "card"]);
export const categoryTypeEnum = pgEnum("category_type", ["income", "expense"]);
export const counterpartyTypeEnum = pgEnum("counterparty_type", ["customer", "supplier", "both"]);
export const txTypeEnum = pgEnum("transaction_type", ["income", "expense", "transfer"]);
export const txSourceEnum = pgEnum("transaction_source", [
  "manual",
  "telegram",
  "ai",
  "payroll",
  "advance",
  "sale",
  "purchase",
]);
export const productKindEnum = pgEnum("product_kind", ["product", "raw_material"]);
export const movementTypeEnum = pgEnum("movement_type", ["in", "out"]);
export const movementReasonEnum = pgEnum("movement_reason", [
  "purchase",
  "sale",
  "production_in",
  "production_out",
  "manual",
  "adjustment",
  "transfer_in",
  "transfer_out",
  "production_check",
  "defect",
]);
export const chargeReasonEnum = pgEnum("charge_reason", ["shortage", "defect", "other"]);
export const branchKindEnum = pgEnum("branch_kind", ["production", "trade", "warehouse"]);
export const salaryTypeEnum = pgEnum("salary_type", ["monthly", "daily"]);
export const payrollStatusEnum = pgEnum("payroll_status", ["draft", "approved", "paid"]);

// ───────────────────────────── Global ─────────────────────────────
export const users = pgTable("users", {
  id: id(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 160 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  locale: varchar("locale", { length: 5 }).notNull().default("uz"),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** sha256(token) — the raw token only lives in the user's cookie */
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ip: varchar("ip", { length: 64 }),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const plans = pgTable("plans", {
  id: id(),
  code: varchar("code", { length: 40 }).notNull().unique(),
  name: varchar("name", { length: 80 }).notNull(),
  priceMonthly: money("price_monthly").notNull().default("0"),
  priceYearly: money("price_yearly").notNull().default("0"),
  currency: varchar("currency", { length: 3 }).notNull().default("UZS"),
  /** { maxUsers, maxEmployees, maxProducts, ai: bool, telegram: bool } — null = unlimited */
  limits: jsonb("limits").$type<PlanLimits>().notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
});
export type PlanLimits = {
  maxUsers: number | null;
  maxEmployees: number | null;
  maxProducts: number | null;
  ai: boolean;
  telegram: boolean;
};

// ───────────────────────────── Tenancy ─────────────────────────────
export const companies = pgTable("companies", {
  id: id(),
  name: varchar("name", { length: 200 }).notNull(),
  tin: varchar("tin", { length: 20 }),
  phone: varchar("phone", { length: 30 }),
  address: text("address"),
  baseCurrency: varchar("base_currency", { length: 3 }).notNull().default("UZS"),
  timezone: varchar("timezone", { length: 64 }).notNull().default("Asia/Tashkent"),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    companyId: companyId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("memberships_company_user_uq").on(t.companyId, t.userId), index("memberships_user_idx").on(t.userId)],
);

export const subscriptions = pgTable("subscriptions", {
  id: id(),
  companyId: companyId().unique(),
  planId: uuid("plan_id")
    .notNull()
    .references(() => plans.id),
  status: subStatusEnum("status").notNull().default("trialing"),
  billingCycle: billingCycleEnum("billing_cycle").notNull().default("monthly"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const billingPayments = pgTable(
  "billing_payments",
  {
    id: id(),
    companyId: companyId(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    billingCycle: billingCycleEnum("billing_cycle").notNull(),
    amount: money("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    provider: varchar("provider", { length: 30 }).notNull(),
    providerRef: varchar("provider_ref", { length: 200 }),
    status: paymentStatusEnum("status").notNull().default("pending"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("billing_payments_company_idx").on(t.companyId)],
);

// ───────────────────────────── Finance ─────────────────────────────
export const exchangeRates = pgTable(
  "exchange_rates",
  {
    id: id(),
    companyId: companyId(),
    currency: varchar("currency", { length: 3 }).notNull(),
    /** 1 unit of `currency` = `rate` units of company base currency */
    rate: rate("rate").notNull(),
    date: date("date").notNull(),
    source: varchar("source", { length: 20 }).notNull().default("manual"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("exchange_rates_uq").on(t.companyId, t.currency, t.date)],
);

// ───────────────────────────── Branches ─────────────────────────────
/**
 * A branch is a physical place that holds stock: a production workshop, a shop or
 * a warehouse. Stock quantities are kept per branch; the moving average cost stays
 * company-wide (a transfer moves goods, not value).
 */
export const branches = pgTable(
  "branches",
  {
    id: id(),
    companyId: companyId(),
    name: varchar("name", { length: 120 }).notNull(),
    kind: branchKindEnum("kind").notNull().default("warehouse"),
    address: varchar("address", { length: 300 }),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("branches_company_idx").on(t.companyId), uniqueIndex("branches_name_uq").on(t.companyId, t.name)],
);

export const branchStock = pgTable(
  "branch_stock",
  {
    companyId: companyId(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    quantity: qty("quantity").notNull().default("0"),
  },
  (t) => [primaryKey({ columns: [t.branchId, t.productId] }), index("branch_stock_product_idx").on(t.productId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    companyId: companyId(),
    name: varchar("name", { length: 120 }).notNull(),
    type: accountTypeEnum("type").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    openingBalance: money("opening_balance").notNull().default("0"),
    /** optional: the cash desk / account of a specific branch */
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("accounts_company_idx").on(t.companyId)],
);

export const categories = pgTable(
  "categories",
  {
    id: id(),
    companyId: companyId(),
    name: varchar("name", { length: 120 }).notNull(),
    type: categoryTypeEnum("type").notNull(),
    color: varchar("color", { length: 9 }).notNull().default("#64748b"),
    /** comma separated keywords used by rule-based auto-categorisation */
    keywords: text("keywords"),
    /** stable key for categories the system posts to (e.g. "salary") */
    systemKey: varchar("system_key", { length: 30 }),
    createdAt: createdAt(),
  },
  (t) => [index("categories_company_idx").on(t.companyId)],
);

export const counterparties = pgTable(
  "counterparties",
  {
    id: id(),
    companyId: companyId(),
    name: varchar("name", { length: 200 }).notNull(),
    type: counterpartyTypeEnum("type").notNull().default("customer"),
    phone: varchar("phone", { length: 30 }),
    tin: varchar("tin", { length: 20 }),
    note: text("note"),
    /** max receivable in base currency; null = no limit */
    creditLimit: money("credit_limit"),
    /** days the customer has to pay a credit sale; null = due on the sale date */
    paymentTermDays: integer("payment_term_days"),
    createdAt: createdAt(),
  },
  (t) => [index("counterparties_company_idx").on(t.companyId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: id(),
    companyId: companyId(),
    type: txTypeEnum("type").notNull(),
    date: date("date").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    toAccountId: uuid("to_account_id").references(() => accounts.id),
    /** amount in the account's currency */
    amount: money("amount").notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    rate: rate("rate").notNull().default("1"),
    amountBase: money("amount_base").notNull(),
    /** transfers only: amount credited to `to_account` in its currency */
    toAmount: money("to_amount"),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    counterpartyId: uuid("counterparty_id").references(() => counterparties.id, { onDelete: "set null" }),
    /** branch the income / expense belongs to (branch P&L); null = company-wide */
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    description: text("description"),
    source: txSourceEnum("source").notNull().default("manual"),
    refType: varchar("ref_type", { length: 30 }),
    refId: uuid("ref_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("transactions_company_date_idx").on(t.companyId, t.date),
    index("transactions_account_idx").on(t.accountId),
    index("transactions_counterparty_idx").on(t.counterpartyId),
    index("transactions_ref_idx").on(t.refType, t.refId),
  ],
);

// ───────────────────────────── Inventory ─────────────────────────────
export const products = pgTable(
  "products",
  {
    id: id(),
    companyId: companyId(),
    name: varchar("name", { length: 200 }).notNull(),
    sku: varchar("sku", { length: 60 }),
    kind: productKindEnum("kind").notNull().default("product"),
    unit: varchar("unit", { length: 20 }).notNull().default("dona"),
    salePrice: money("sale_price").notNull().default("0"),
    minStock: qty("min_stock").notNull().default("0"),
    /** cached running balance — maintained by inventory service inside the same tx */
    quantity: qty("quantity").notNull().default("0"),
    /** moving weighted average cost in base currency */
    avgCost: numeric("avg_cost", { precision: 18, scale: 4 }).notNull().default("0"),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("products_company_idx").on(t.companyId), uniqueIndex("products_sku_uq").on(t.companyId, t.sku)],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    companyId: companyId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    type: movementTypeEnum("type").notNull(),
    reason: movementReasonEnum("reason").notNull(),
    quantity: qty("quantity").notNull(),
    unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
    totalCost: money("total_cost").notNull(),
    /** company-wide balance after this movement */
    balanceAfter: qty("balance_after").notNull(),
    /** balance of this branch after this movement */
    branchBalanceAfter: qty("branch_balance_after").notNull(),
    avgCostAfter: numeric("avg_cost_after", { precision: 18, scale: 4 }).notNull(),
    date: date("date").notNull(),
    refType: varchar("ref_type", { length: 30 }),
    refId: uuid("ref_id"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    /** insertion order — movements of one day share a timestamp, this keeps history deterministic */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("stock_movements_product_idx").on(t.productId, t.seq), index("stock_movements_company_idx").on(t.companyId, t.date), index("stock_movements_branch_idx").on(t.branchId, t.productId)],
);

export const sales = pgTable(
  "sales",
  {
    id: id(),
    companyId: companyId(),
    number: integer("number").notNull(),
    date: date("date").notNull(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    counterpartyId: uuid("counterparty_id").references(() => counterparties.id, { onDelete: "set null" }),
    currency: varchar("currency", { length: 3 }).notNull(),
    rate: rate("rate").notNull().default("1"),
    total: money("total").notNull(),
    totalBase: money("total_base").notNull(),
    costBase: money("cost_base").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("sales_number_uq").on(t.companyId, t.number), index("sales_company_date_idx").on(t.companyId, t.date), index("sales_branch_idx").on(t.branchId, t.date)],
);

export const saleItems = pgTable("sale_items", {
  id: id(),
  companyId: companyId(),
  saleId: uuid("sale_id")
    .notNull()
    .references(() => sales.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  quantity: qty("quantity").notNull(),
  price: money("price").notNull(),
  total: money("total").notNull(),
  unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
});

export const purchases = pgTable(
  "purchases",
  {
    id: id(),
    companyId: companyId(),
    number: integer("number").notNull(),
    date: date("date").notNull(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    counterpartyId: uuid("counterparty_id").references(() => counterparties.id, { onDelete: "set null" }),
    currency: varchar("currency", { length: 3 }).notNull(),
    rate: rate("rate").notNull().default("1"),
    total: money("total").notNull(),
    totalBase: money("total_base").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("purchases_number_uq").on(t.companyId, t.number), index("purchases_company_date_idx").on(t.companyId, t.date)],
);

export const purchaseItems = pgTable("purchase_items", {
  id: id(),
  companyId: companyId(),
  purchaseId: uuid("purchase_id")
    .notNull()
    .references(() => purchases.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  quantity: qty("quantity").notNull(),
  price: money("price").notNull(),
  total: money("total").notNull(),
});

export const productions = pgTable(
  "productions",
  {
    id: id(),
    companyId: companyId(),
    date: date("date").notNull(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    quantity: qty("quantity").notNull(),
    totalCost: money("total_cost").notNull(),
    unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("productions_company_date_idx").on(t.companyId, t.date)],
);

export const productionInputs = pgTable("production_inputs", {
  id: id(),
  companyId: companyId(),
  productionId: uuid("production_id")
    .notNull()
    .references(() => productions.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  quantity: qty("quantity").notNull(),
  unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
  totalCost: money("total_cost").notNull(),
});

/** Bill of materials: how much of each raw material one unit of a finished product needs. */
export const productRecipes = pgTable(
  "product_recipes",
  {
    companyId: companyId(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    materialId: uuid("material_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    quantity: numeric("quantity", { precision: 18, scale: 6 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.productId, t.materialId] })],
);

/**
 * End-of-day production check: the raw materials left in a production branch are
 * counted and compared with the book balance (opening + issued − consumed by norm).
 * The difference is written off (overuse) or taken in (saving) at average cost.
 */
export const productionChecks = pgTable(
  "production_checks",
  {
    id: id(),
    companyId: companyId(),
    number: integer("number").notNull(),
    date: date("date").notNull(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    varianceCost: money("variance_cost").notNull(),
    /** written-off defective / spoiled goods of the day */
    defectCost: money("defect_cost").notNull().default("0"),
    /** employee answerable for the workshop's shortage, if any */
    responsibleId: uuid("responsible_id").references(() => employees.id, { onDelete: "set null" }),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("production_checks_branch_date_uq").on(t.branchId, t.date), index("production_checks_company_date_idx").on(t.companyId, t.date)],
);

export const productionCheckItems = pgTable("production_check_items", {
  id: id(),
  companyId: companyId(),
  checkId: uuid("check_id")
    .notNull()
    .references(() => productionChecks.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  opening: qty("opening").notNull(),
  received: qty("received").notNull(),
  consumed: qty("consumed").notNull(),
  norm: qty("norm").notNull(),
  otherOut: qty("other_out").notNull(),
  /** defective / spoiled quantity written off by the same check */
  defect: qty("defect").notNull().default("0"),
  book: qty("book").notNull(),
  counted: qty("counted").notNull(),
  difference: qty("difference").notNull(),
  unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
  varianceCost: money("variance_cost").notNull(),
});

/** Defective or spoiled goods entered at the end of the day, with the employee they are attributed to. */
export const productionDefects = pgTable("production_defects", {
  id: id(),
  companyId: companyId(),
  checkId: uuid("check_id")
    .notNull()
    .references(() => productionChecks.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  quantity: qty("quantity").notNull(),
  unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
  totalCost: money("total_cost").notNull(),
  employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
  chargeId: uuid("charge_id"),
  note: text("note"),
});

export const stockTransfers = pgTable(
  "stock_transfers",
  {
    id: id(),
    companyId: companyId(),
    number: integer("number").notNull(),
    date: date("date").notNull(),
    fromBranchId: uuid("from_branch_id")
      .notNull()
      .references(() => branches.id),
    toBranchId: uuid("to_branch_id")
      .notNull()
      .references(() => branches.id),
    /** value moved, base currency, at average cost */
    totalCost: money("total_cost").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("stock_transfers_number_uq").on(t.companyId, t.number), index("stock_transfers_company_date_idx").on(t.companyId, t.date)],
);

export const stockTransferItems = pgTable("stock_transfer_items", {
  id: id(),
  companyId: companyId(),
  transferId: uuid("transfer_id")
    .notNull()
    .references(() => stockTransfers.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  quantity: qty("quantity").notNull(),
  unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
});

// ───────────────────────────── HR & Payroll ─────────────────────────────
export const employees = pgTable(
  "employees",
  {
    id: id(),
    companyId: companyId(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    position: varchar("position", { length: 120 }),
    phone: varchar("phone", { length: 30 }),
    salaryType: salaryTypeEnum("salary_type").notNull().default("monthly"),
    /** monthly salary or daily rate, in company base currency */
    salaryAmount: money("salary_amount").notNull().default("0"),
    hiredAt: date("hired_at"),
    isActive: boolean("is_active").notNull().default(true),
    /** where the employee works — payroll is charged to this branch in the branch P&L */
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    /** written full material liability contract (Labour Code art. 342) — otherwise liable up to the average monthly wage */
    fullLiability: boolean("full_liability").notNull().default(false),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("employees_company_idx").on(t.companyId)],
);

export const payrollRuns = pgTable(
  "payroll_runs",
  {
    id: id(),
    companyId: companyId(),
    title: varchar("title", { length: 120 }).notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    workingDays: integer("working_days").notNull(),
    status: payrollStatusEnum("status").notNull().default("draft"),
    totalGross: money("total_gross").notNull().default("0"),
    totalAdvances: money("total_advances").notNull().default("0"),
    totalCharges: money("total_charges").notNull().default("0"),
    totalNet: money("total_net").notNull().default("0"),
    totalPaid: money("total_paid").notNull().default("0"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("payroll_runs_company_idx").on(t.companyId, t.periodStart)],
);

export const payrollItems = pgTable(
  "payroll_items",
  {
    id: id(),
    companyId: companyId(),
    payrollRunId: uuid("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id),
    /** branch of the employee when the run was created (branch P&L) */
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    salaryType: salaryTypeEnum("salary_type").notNull(),
    salaryAmount: money("salary_amount").notNull(),
    daysWorked: numeric("days_worked", { precision: 6, scale: 2 }).notNull(),
    bonus: money("bonus").notNull().default("0"),
    deduction: money("deduction").notNull().default("0"),
    gross: money("gross").notNull(),
    advancesDeducted: money("advances_deducted").notNull().default("0"),
    /** damages recovered from the employee (shortages, defects) */
    chargesDeducted: money("charges_deducted").notNull().default("0"),
    net: money("net").notNull(),
    paidAmount: money("paid_amount").notNull().default("0"),
  },
  (t) => [uniqueIndex("payroll_items_run_employee_uq").on(t.payrollRunId, t.employeeId)],
);

/**
 * Damage the company recovers from an employee (Labour Code art. 269–270, 340–342):
 * shortages found by a production check, defects, or anything else. Only charges with
 * the employee's written consent are deducted from payroll, at most 50 % of the wage
 * per payment together with other deductions; the rest carries over.
 */
export const employeeCharges = pgTable(
  "employee_charges",
  {
    id: id(),
    companyId: companyId(),
    number: integer("number").notNull(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    date: date("date").notNull(),
    reason: chargeReasonEnum("reason").notNull(),
    amount: money("amount").notNull(),
    deducted: money("deducted").notNull().default("0"),
    /** forgiven / written off part */
    cancelled: money("cancelled").notNull().default("0"),
    consent: boolean("consent").notNull().default(false),
    checkId: uuid("check_id").references(() => productionChecks.id, { onDelete: "set null" }),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("employee_charges_employee_idx").on(t.employeeId, t.date), index("employee_charges_company_date_idx").on(t.companyId, t.date)],
);

export const employeeChargeDeductions = pgTable("employee_charge_deductions", {
  id: id(),
  companyId: companyId(),
  chargeId: uuid("charge_id")
    .notNull()
    .references(() => employeeCharges.id, { onDelete: "cascade" }),
  payrollItemId: uuid("payroll_item_id")
    .notNull()
    .references(() => payrollItems.id, { onDelete: "cascade" }),
  amount: money("amount").notNull(),
});

export const salaryAdvances = pgTable(
  "salary_advances",
  {
    id: id(),
    companyId: companyId(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    amount: money("amount").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    /** set when the advance has been deducted from a payroll */
    payrollItemId: uuid("payroll_item_id").references(() => payrollItems.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("salary_advances_employee_idx").on(t.employeeId)],
);

// ───────────────────────────── Platform ─────────────────────────────
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 60 }).notNull(),
    entity: varchar("entity", { length: 60 }).notNull(),
    entityId: varchar("entity_id", { length: 64 }),
    data: jsonb("data"),
    ip: varchar("ip", { length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_company_idx").on(t.companyId, t.createdAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    companyId: companyId(),
    type: varchar("type", { length: 40 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_company_idx").on(t.companyId, t.createdAt)],
);

export const telegramBots = pgTable("telegram_bots", {
  id: id(),
  companyId: companyId().unique(),
  botUsername: varchar("bot_username", { length: 64 }).notNull(),
  /** AES-256-GCM encrypted bot token */
  tokenEnc: text("token_enc").notNull(),
  webhookSecret: varchar("webhook_secret", { length: 64 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  dailyReport: boolean("daily_report").notNull().default(true),
  createdAt: createdAt(),
});

export const telegramLinks = pgTable(
  "telegram_links",
  {
    id: id(),
    companyId: companyId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    chatId: varchar("chat_id", { length: 32 }),
    linkCode: varchar("link_code", { length: 16 }).unique(),
    linkedAt: timestamp("linked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("telegram_links_company_user_uq").on(t.companyId, t.userId), index("telegram_links_chat_idx").on(t.chatId)],
);

export const aiRequests = pgTable(
  "ai_requests",
  {
    id: id(),
    companyId: companyId(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    kind: varchar("kind", { length: 40 }).notNull(),
    input: text("input"),
    output: text("output"),
    tokens: integer("tokens"),
    createdAt: createdAt(),
  },
  (t) => [index("ai_requests_company_idx").on(t.companyId, t.createdAt)],
);

/** Per-company document counters (sales / purchases numbering) */
export const counters = pgTable(
  "counters",
  {
    companyId: companyId(),
    key: varchar("key", { length: 30 }).notNull(),
    value: integer("value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.key] })],
);

/** Tables protected by RLS (kept here so the policy SQL and the schema never drift). */
export const TENANT_TABLES = [
  "memberships",
  "subscriptions",
  "billing_payments",
  "exchange_rates",
  "branches",
  "branch_stock",
  "stock_transfers",
  "stock_transfer_items",
  "product_recipes",
  "production_checks",
  "production_check_items",
  "production_defects",
  "employee_charges",
  "employee_charge_deductions",
  "accounts",
  "categories",
  "counterparties",
  "transactions",
  "products",
  "stock_movements",
  "sales",
  "sale_items",
  "purchases",
  "purchase_items",
  "productions",
  "production_inputs",
  "employees",
  "payroll_runs",
  "payroll_items",
  "salary_advances",
  "notifications",
  "telegram_bots",
  "telegram_links",
  "ai_requests",
  "counters",
] as const;

