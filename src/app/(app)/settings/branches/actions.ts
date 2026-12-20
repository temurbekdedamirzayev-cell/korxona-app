"use server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@/db";
import { tenantAction, zBool, zId, zOptText, zText } from "@/lib/action";
import { audit } from "@/lib/services/audit";
import { assertBranchEmpty, getBranch } from "@/lib/services/branches";
import { AppError } from "@/lib/errors";

const kind = z.enum(["production", "trade", "warehouse"]);

export const createBranchAction = tenantAction(
  { permission: "settings.manage", schema: z.object({ name: zText(120), kind, address: zOptText(300) }) },
  async (input, ctx, tx) => {
    const dup = await tx
      .select({ id: schema.branches.id })
      .from(schema.branches)
      .where(and(eq(schema.branches.companyId, ctx.companyId), eq(schema.branches.name, input.name)));
    if (dup.length) throw new AppError("errors.validation", input.name);
    const [row] = await tx.insert(schema.branches).values({ companyId: ctx.companyId, ...input }).returning();
    await audit(tx, ctx, "create", "branch", row!.id, input);
  },
);

export const updateBranchAction = tenantAction(
  { permission: "settings.manage", schema: z.object({ id: zId, name: zText(120), kind, address: zOptText(300), archived: zBool }) },
  async ({ id, archived, ...input }, ctx, tx) => {
    const b = await getBranch(tx, ctx.companyId, id);
    if (!b) throw new AppError("errors.notFound");
    if (archived && !b.isArchived) {
      await assertBranchEmpty(tx, ctx.companyId, id);
      const active = await tx
        .select({ id: schema.branches.id })
        .from(schema.branches)
        .where(and(eq(schema.branches.companyId, ctx.companyId), eq(schema.branches.isArchived, false)));
      if (active.length <= 1) throw new AppError("errors.forbidden"); // keep at least one active branch
    }
    await tx
      .update(schema.branches)
      .set({ ...input, isArchived: archived })
      .where(and(eq(schema.branches.id, id), eq(schema.branches.companyId, ctx.companyId)));
    await audit(tx, ctx, "update", "branch", id, { ...input, archived });
  },
);
