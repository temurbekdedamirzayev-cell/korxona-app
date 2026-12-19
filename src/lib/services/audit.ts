import "server-only";
import type { Tx } from "@/db";
import { schema } from "@/db";

export async function audit(
  tx: Tx,
  ctx: { companyId: string | null; userId: string | null; ip?: string | null },
  action: string,
  entity: string,
  entityId?: string | null,
  data?: unknown,
) {
  await tx.insert(schema.auditLogs).values({
    companyId: ctx.companyId,
    userId: ctx.userId,
    action,
    entity,
    entityId: entityId ?? null,
    data: data === undefined ? null : (data as object),
    ip: ctx.ip ?? null,
  });
}
