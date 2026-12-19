import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db";

export async function nextNumber(tx: Tx, companyId: string, key: string) {
  const res = await tx.execute<{ value: number }>(sql`
    insert into counters (company_id, key, value) values (${companyId}, ${key}, 1)
    on conflict (company_id, key) do update set value = counters.value + 1
    returning value`);
  return res.rows[0]!.value;
}
