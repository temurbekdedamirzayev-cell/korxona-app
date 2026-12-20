import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

const globalForDb = globalThis as unknown as { pgPool?: Pool };

export const pool =
  globalForDb.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
  });
if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool;

/**
 * Raw handle. Tables protected by RLS return **no rows** through it, because no
 * tenant is set — use `withTenant` or `withSystem` instead.
 */
export const db = drizzle(pool, { schema });

/**
 * Run `fn` inside a transaction scoped to one company. Postgres RLS policies read
 * `app.company_id`, so even a query that forgets its `where company_id = …`
 * cannot see or write another tenant's rows.
 */
export async function withTenant<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
    return fn(tx);
  });
}

/**
 * Cross-tenant access for platform code paths only: authentication, company
 * switching, super-admin, billing webhooks, Telegram webhook routing, crons.
 */
export async function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);
    return fn(tx);
  });
}

export { schema };
