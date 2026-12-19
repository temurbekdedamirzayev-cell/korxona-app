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
| Inventory | `products` (goods/raw material, cached `quantity` + moving-average `avg_cost`, min stock), `stock_movements` (every in/out with unit cost), `sales`/`sale_items`, `purchases`/`purchase_items`, `productions`/`production_inputs` |
| HR | `employees` (monthly/daily salary), `salary_advances`, `payroll_runs`, `payroll_items` |
| Platform | `audit_logs`, `notifications`, `telegram_bots` (token AES-256-GCM encrypted), `telegram_links`, `ai_requests`, `counters` (document numbering) |

Money is `numeric(18,2)`, quantities `numeric(18,3)`, rates `numeric(18,6)`. Every monetary row
stores the original currency **and** the base-currency amount at the rate of that day, so reports
never depend on today's rate.

## 5. Domain rules

* **Accounts:** balance = opening + Σ income − Σ expense ± transfers; overdraft is rejected under a
  row lock (`SELECT … FOR UPDATE`).
* **Inventory:** moving weighted average cost; stock-out locks the product row and refuses negative
  stock; low stock raises a notification (and Telegram alert).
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
   14-day retention); copy the file off-site (S3 / R2) with server-side encryption.
3. **Restore drill:** monthly, restore the latest dump into a staging database and run
   `npm test` against it.
4. **Single-tenant restore:** restore the dump into a scratch database and copy that company's rows
   (`where company_id = …`) back — possible because every tenant row carries `company_id`.

## 9. Scaling notes

Stateless app servers behind a load balancer; PgBouncer in transaction mode works with the
transaction-local settings; move the rate limiter and notifications fan-out to Redis; add read
replicas for reports; partition `transactions` / `stock_movements` by `company_id` hash when they grow.
