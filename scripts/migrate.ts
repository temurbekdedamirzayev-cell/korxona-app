/**
 * Applies Drizzle migrations, then (re)creates Row Level Security policies for
 * every tenant table. Idempotent — safe to run on every deploy.
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { TENANT_TABLES } from "../src/db/schema";

const TENANT_PREDICATE = `(current_setting('app.bypass_rls', true) = 'on'
   OR company_id = nullif(current_setting('app.company_id', true), '')::uuid)`;

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder: "./drizzle" });

  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const table of [...TENANT_TABLES, "audit_logs"]) {
      await client.query(`alter table "${table}" enable row level security`);
      // FORCE makes the policy apply to the table owner too (the app role owns the tables).
      await client.query(`alter table "${table}" force row level security`);
      await client.query(`drop policy if exists tenant_isolation on "${table}"`);
      await client.query(
        `create policy tenant_isolation on "${table}" using ${TENANT_PREDICATE} with check ${TENANT_PREDICATE}`,
      );
    }
    await client.query("commit");
    console.log(`✔ migrations applied, RLS enforced on ${TENANT_TABLES.length + 1} tables`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
