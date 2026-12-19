/**
 * Integration test: Postgres row-level security isolates tenants.
 * Runs only when DATABASE_URL is set (migrated database, non-superuser role).
 */
import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

const run = Boolean(process.env.DATABASE_URL);

describe.skipIf(!run)("row-level security", async () => {
  const { schema, withSystem, withTenant, pool } = await import("@/db");
  const [a, b] = await withSystem((tx) =>
    tx.insert(schema.companies).values([{ name: "RLS test A" }, { name: "RLS test B" }]).returning(),
  );
  await withSystem((tx) =>
    tx.insert(schema.accounts).values([
      { companyId: a!.id, name: "A cash", type: "cash", currency: "UZS" },
      { companyId: b!.id, name: "B cash", type: "cash", currency: "UZS" },
    ]),
  );

  afterAll(async () => {
    await withSystem((tx) => tx.delete(schema.companies).where(inArray(schema.companies.id, [a!.id, b!.id])));
    await pool.end();
  });

  it("a tenant sees only its own rows, even without a WHERE clause", async () => {
    const rows = await withTenant(a!.id, (tx) => tx.select().from(schema.accounts));
    expect(rows.map((r) => r.name)).toEqual(["A cash"]);
  });

  it("a tenant cannot read another tenant's rows by id", async () => {
    const rows = await withTenant(a!.id, (tx) => tx.select().from(schema.accounts).where(eq(schema.accounts.companyId, b!.id)));
    expect(rows).toHaveLength(0);
  });

  it("a tenant cannot write rows for another tenant", async () => {
    await expect(
      withTenant(a!.id, (tx) => tx.insert(schema.accounts).values({ companyId: b!.id, name: "evil", type: "cash", currency: "UZS" })),
    ).rejects.toThrow();
  });

  it("a tenant cannot update another tenant's rows", async () => {
    const res = await withTenant(a!.id, (tx) =>
      tx.update(schema.accounts).set({ name: "hacked" }).where(eq(schema.accounts.companyId, b!.id)).returning(),
    );
    expect(res).toHaveLength(0);
  });
});
