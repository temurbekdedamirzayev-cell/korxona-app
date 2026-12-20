# Architecture

## 1. Overview

```
Browser ──► Next.js (App Router)
              ├─ proxy.ts              — redirects anonymous users to /login
              ├─ Server Components     — read data through withTenant()
              ├─ Server Actions        — tenantAction(): auth → permission → subscription → zod → RLS tx → audit
              ├─ /api/telegram/[botId] — Telegram webhook (secret header)
              ├─ /api/cron/daily       — housekeeping + scheduled reports (Bearer secret)
              ├─ /api/billing/webhook  — payment provider callbacks (HMAC)
              └─ /api/health
                    │
                    ▼
            PostgreSQL (one database, shared schema, row-level security on every tenant table)
                    ▲
            External: OpenAI API · Telegram Bot API · CBU exchange rates (cbu.uz) · payment provider
```

Code layout:

| Path | Purpose |
| --- | --- |
| `src/db/schema.ts` | Drizzle schema — single source of truth (migrations in `drizzle/`) |
| `src/db/index.ts` | Pool, `withTenant(companyId, fn)`, `withSystem(fn)` |
| `src/lib/auth/*` | Sessions, passwords, roles → permissions, request context |
| `src/lib/action.ts` | `tenantAction` wrapper + zod helpers |
| `src/lib/services/*` | Domain logic (accounting, inventory, payroll, reports, billing, ai, telegram, rates, audit) — UI-agnostic, reused by UI, Telegram and AI |
| `src/lib/i18n/*` | Typed dictionaries uz / ru / en |
| `src/app/(app)/*` | Tenant application (dashboard, finance, inventory, hr, reports, ai, settings) |
| `src/app/admin/*` | Super admin console |
| `src/components/*` | UI kit (shadcn-style), shell, charts |

## 2. Multi-tenancy

* **Model:** shared database, shared schema, `company_id` on every tenant-owned row.
* **Isolation is enforced by PostgreSQL, not only by application code.** `scripts/migrate.ts`
  enables `ROW LEVEL SECURITY` **and `FORCE`** on every table in `TENANT_TABLES` (+ `audit_logs`) with:

  ```sql
  create policy tenant_isolation on <table> using (
    current_setting('app.bypass_rls', true) = 'on'
    or company_id = nullif(current_setting('app.company_id', true), '')::uuid
  );
  ```
* `withTenant(companyId, fn)` opens a transaction and runs `set_config('app.company_id', …, true)`
  (transaction-local, safe with pooling). A forgotten `where company_id = …` returns nothing from
  other tenants; inserting a row for another tenant fails. `tests/rls.test.ts` proves this.
* `withSystem(fn)` sets `app.bypass_rls` — used only by authentication, onboarding, cron,
  webhooks and the super admin console.
* The app role must not be a superuser or have `BYPASSRLS`.
* A user can belong to many companies (`memberships`, one role per company). The active company
  is a cookie that is re-validated against memberships on every request.

## 3. Roles & permissions

`owner`, `admin`, `accountant`, `manager`, `employee` map to fine-grained permissions in
`src/lib/auth/permissions.ts` (e.g. `transactions.create`, `inventory.manage`, `payroll.manage`,
`reports.view`, `billing.manage`, `audit.view`). Navigation, pages (`requirePagePermission`), server
actions (`tenantAction({ permission })`) and Telegram commands all check the same table. The matrix
is visible in *Settings → Members*. Super admin is a separate platform flag on `users`.

## 4. Database schema (main tables)

| Area | Tables |
| --- | --- |
| Identity | `users`, `sessions` (sha-256 of token), `memberships` |
| SaaS | `companies`, `plans` (prices + limits JSON), `subscriptions`, `billing_payments` |
| Finance | `accounts` (cash/bank/card, any currency), `categories` (income/expense, keywords, system keys), `counterparties`, `transactions` (amount, currency, rate, amount_base, transfer leg, source, ref to documents), `exchange_rates` |
| Branches | `branches` (production / trade / warehouse), `branch_stock` (quantity per branch × product), `stock_transfers` / `stock_transfer_items` |
| Production control | `product_recipes` (materials per 1 unit of a finished product), `production_checks` / `production_check_items` (end-of-day count of a workshop), `production_defects` (defective / spoiled goods written off at the check, with the employee at fault) |
| Inventory | `products` (goods/raw material, cached company `quantity` + moving-average `avg_cost`, min stock), `stock_movements` (every in/out with unit cost, branch and branch balance), `sales`/`sale_items`, `purchases`/`purchase_items`, `productions`/`production_inputs` |
| HR | `employees` (monthly/daily salary, full-liability flag), `salary_advances`, `payroll_runs`, `payroll_items`, `employee_charges` (damages recovered from employees), `employee_charge_deductions` (what each payroll deducted from each charge) |
| Platform | `audit_logs`, `notifications`, `telegram_bots` (token AES-256-GCM encrypted), `telegram_links`, `ai_requests`, `counters` (document numbering) |

Money is `numeric(18,2)`, quantities `numeric(18,3)`, rates `numeric(18,6)`. Every monetary row
stores the original currency **and** the base-currency amount at the rate of that day, so reports
never depend on today's rate.

## 5. Domain rules

* **Accounts:** balance = opening + Σ income − Σ expense ± transfers; overdraft is rejected under a
  row lock (`SELECT … FOR UPDATE`).
* **Inventory:** moving weighted average cost; stock-out locks the product row and refuses negative
  stock; low stock raises a notification (and Telegram alert).
* **Branches:** every company starts with one main warehouse. Stock is kept per branch
  (`branch_stock`); the average cost stays company-wide. A sale, purchase or production names its
  branch; production runs only in production / warehouse branches and consumes and receives in the
  same branch. A transfer writes `transfer_out` + `transfer_in` at the current average cost, so the
  company quantity and value do not change. Locks: product row, then branch rows in id order (no
  deadlock between opposite transfers). Accounts, transactions, employees and payroll items carry an
  optional branch, which drives the per-branch P&L. A branch can be archived only when it is empty.
* **Recipes and the daily production check:** a finished product can have a recipe (raw materials
  per 1 unit). Production with no materials entered consumes exactly the recipe × quantity; entered
  materials are used as given. Raw materials are issued from the warehouse to the workshop with a
  transfer. At the end of the day the workshop's leftovers are counted: for every material the check
  stores opening + issued − consumed − other outs = book, the recipe norm for the day's output, the
  counted quantity and the difference. A shortage is written off and a surplus taken in at average
  cost (`production_check` movements), and the net amount appears in P&L as production losses (company
  and per branch). One check per workshop and day; a day can only be closed when the workshop has no
  later-dated movements, and a day left open rolls its difference into the next check.
  Defective or spoiled goods are entered at the check: they leave the stock first (`defect`
  movements, at average cost) and the count is compared with the book after them. Each defect can be
  attributed to an employee and charged to them; part or all of the day's shortage can be charged to
  the employee responsible for the workshop.
* **Damages recovered from employees** (Labour Code of Uzbekistan): without a full-liability contract
  a charge may not exceed the average monthly wage (art. 340: mean gross of the last six approved
  payrolls, else the contractual salary); with one, the whole damage (art. 341–342). A charge is
  deducted from the wage only with the employee's written consent (art. 269); a payroll deducts the
  consented charges after advances, oldest first and in parts, so that all deductions stay within 50 %
  of the gross (art. 270). The allocation is written on approval with the charges locked. A charge can
  be forgiven (its open part is cancelled). In P&L, defects are a loss and charges (less cancellations)
  are recoveries that reduce losses, company-wide and per branch.
* **Wholesale credit:** a counterparty may have a credit limit and payment term. A sale's unpaid part
  is rejected when debt + unpaid would exceed the limit; the counterparty row is locked, so two
  concurrent sales cannot both pass. Receivables aging applies payments made at the sale to that
  sale, and other settlements FIFO to the oldest invoices; overdue = past the payment term.
* **Sales / purchases** create stock movements and, when paid, a linked transaction; unpaid parts
  become receivables / payables per counterparty; settlements reduce them.
* **Production** consumes raw materials at average cost and receives finished goods at the summed cost.
* **Payroll:** monthly = salary × min(days, working days) / working days + bonus; daily = rate × days
  + bonus. Pending advances are deducted automatically (oldest first). Approve locks the run; pay
  creates salary expense transactions from the chosen cash or bank account.
* **P&L (accrual):** revenue = sales + P&L income; COGS = average cost of sold goods; opex = P&L
  expenses (purchases and debt settlements are excluded, they are balance-sheet movements); payroll =
  approved runs by period end.

## 6. Subscriptions

Trial (14 days) → active (monthly / yearly) → past_due (3-day grace) → expired. Expired companies
are **read-only**: every write action is blocked in `tenantAction`, data stays visible and
exportable. Plan limits (users, employees, products) and features (AI, Telegram) are checked in the
service layer. Payment providers implement one `checkout()` interface; confirmation arrives through
a signed webhook or the super admin console and is idempotent (`markPaymentPaid`).

## 7. Security

| Concern | Measure |
| --- | --- |
| Tenant isolation | PostgreSQL RLS with FORCE, transaction-local tenant setting, integration tests |
| Authentication | bcrypt (cost 12), constant-time login path, httpOnly + SameSite=Lax + Secure cookies, hashed session tokens, 30-day rolling expiry, logout invalidates server-side |
| Brute force | Rate limits on login / registration / webhooks (in-memory; swap for Redis when scaling horizontally) |
| Authorization | Permission check in every page, action and bot command |
| Input validation | Zod schemas on every action and webhook; parameterized SQL only |
| Secrets at rest | Telegram tokens AES-256-GCM (`ENCRYPTION_KEY`); passwords bcrypt |
| Webhooks / cron | Telegram secret header, HMAC-signed payment webhook, Bearer secret for cron — all compared in constant time |
| Audit trail | `audit_logs` (who, what, when, IP, payload) for every mutation, logins and admin actions |
| HTTP | Security headers: HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; Server Actions have built-in CSRF origin checks |
| AI | Model output is parsed into a whitelisted command shape and validated before anything is written |

## 8. Backup & recovery

1. **Continuous:** run PostgreSQL with WAL archiving (managed Postgres PITR, or `pgBackRest` /
   `wal-g` to object storage) — recovery point objective ≈ minutes.
2. **Daily logical dump:** `scripts/backup.sh` (`pg_dump -Fc`, verified with `pg_restore --list`,
   14-day retention); the dump runs with `app.bypass_rls=on` and `--enable-row-security`,
   because FORCE RLS would otherwise hide or refuse tenant rows; copy the file off-site (S3 / R2) with server-side encryption.
3. **Restore drill:** monthly, restore the latest dump into a staging database and run
   `npm test` against it.
4. **Single-tenant restore:** restore the dump into a scratch database and copy that company's rows
   (`where company_id = …`) back — possible because every tenant row carries `company_id`.

## 9. Scaling notes

Stateless app servers behind a load balancer; PgBouncer in transaction mode works with the
transaction-local settings; move the rate limiter and notifications fan-out to Redis; add read
replicas for reports; partition `transactions` / `stock_movements` by `company_id` hash when they grow.
