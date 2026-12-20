# Korxona — business accounting & management SaaS

Multi-tenant cloud platform for small and mid-sized companies: finance (multi-currency cash/bank),
inventory & production, payroll with advances, reports, an AI assistant and a Telegram bot.
UI in **Uzbek** (default), **Russian** and **English**, light/dark themes.

> Architecture, database schema, security model and backup strategy: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Stack

Next.js 16 (App Router, Server Actions, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 with
shadcn-style components (Radix primitives) · PostgreSQL 14+ with row-level security · Drizzle ORM ·
Recharts · Zod · OpenAI API (optional) · Telegram Bot API.

## Quick start

```bash
cp .env.example .env            # fill ENCRYPTION_KEY, CRON_SECRET, SUPERADMIN_PASSWORD
#   openssl rand -base64 32     → ENCRYPTION_KEY
npm install
npm run db:migrate              # schema + RLS policies
npm run db:seed -- --demo       # plans, super admin, demo company with ~3 months of data
npm run dev                     # http://localhost:3000
```

The database role in `DATABASE_URL` **must not be a superuser** (superusers bypass RLS).

```sql
create role korxona login password '…';
create database korxona owner korxona;
```

### Demo accounts (after `db:seed -- --demo`)

| Role | Email | Password |
| --- | --- | --- |
| Company owner | `demo@korxona.uz` | `Demo12345!` |
| Accountant | `buxgalter@korxona.uz` | `Demo12345!` |
| Super admin | `SUPERADMIN_EMAIL` | `SUPERADMIN_PASSWORD` |

## Scripts

| Command | |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run db:generate` | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations and (re)apply RLS policies |
| `npm run db:seed [-- --demo]` | Plans + super admin (+ demo data) |
| `npm test` | Unit tests; RLS integration tests run when `DATABASE_URL` is set |
| `npm run sim` | 50 different businesses × 60 days of operations through the service layer, audited with accounting / inventory / payroll invariants → `docs/BUSINESS_TEST_REPORT.md` |
| `npm run sim:branches` | 12 manufacturers with production, warehouse and shop branches selling to wholesale buyers on credit (limits, terms, USD buyers) × 75 days, plus concurrency and negative tests → `docs/BRANCH_TEST_REPORT.md` |
| `npm run sim:production` | 12 manufacturers × 45 days of receipt → warehouse → workshop → production by recipe → end-of-day count, with real overuse, savings, incidents and defects; recovers shortages and defects from employees and deducts them in payroll (consent, 50 % cap, liability limits); checks that every difference is found exactly → `docs/PRODUCTION_CHECK_REPORT.md` |
| `npm run typecheck` / `lint` | |
| `scripts/backup.sh` | Compressed `pg_dump` with retention |

## Integrations

- **Cron** — call `GET /api/cron/daily` once a day with `Authorization: Bearer $CRON_SECRET`
  (expires subscriptions, cleans sessions, sends Telegram daily/monthly reports).
- **Telegram** — owner pastes a BotFather token in *Settings → Telegram*; the webhook
  `APP_URL/api/telegram/<botId>` is registered automatically (needs a public HTTPS `APP_URL`).
  Users link their chat with a one-time `/start CODE`.
- **OpenAI** — set `OPENAI_API_KEY`; without it the assistant uses built-in rule-based parsing and analysis.
- **Payments** — `BILLING_PROVIDER=manual` (super admin confirms) or `demo` (instant, dev only).
  Real providers (Payme, Click, Stripe…) plug into `src/lib/services/billing.ts` and
  `POST /api/billing/webhook/[provider]` (HMAC-signed).
- **Health** — `GET /api/health`.
