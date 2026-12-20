"use server";
import { z } from "zod";
import { tenantAction, zBool, zDate, zId, zNonNeg, zOptId, zOptNonNeg, zOptText, zPos } from "@/lib/action";
import { audit } from "@/lib/services/audit";
import { createProductionCheck, productionDayReview, setRecipe, type DayReview } from "@/lib/services/production";

export const setRecipeAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({
      productId: zId,
      items: z.array(z.object({ materialId: zId, quantity: zPos })).max(50).default([]),
    }),
  },
  async (input, ctx, tx) => {
    await setRecipe(tx, ctx, input.productId, input.items);
    await audit(tx, ctx, "update", "recipe", input.productId, { items: input.items });
  },
);

/** Read-only: what the branch issued, consumed and should still hold on the day. */
export const loadProductionDayAction = tenantAction<z.ZodType<{ branchId: string; date: string }>, DayReview>(
  { permission: "inventory.manage", write: false, schema: z.object({ branchId: zId, date: zDate }) },
  async (input, ctx, tx) => productionDayReview(tx, ctx, input.branchId, input.date),
);

export const createProductionCheckAction = tenantAction(
  {
    permission: "inventory.manage",
    schema: z.object({
      branchId: zId,
      date: zDate,
      items: z.array(z.object({ productId: zId, counted: zNonNeg })).max(500),
      defectsJson: z
        .array(z.object({ productId: zId, quantity: zPos, employeeId: z.string().uuid().nullable(), charge: z.enum(["none", "consent", "pending"]), note: z.string().max(300).nullable() }))
        .max(200)
        .default([]),
      responsibleId: zOptId,
      shortageAmount: zOptNonNeg,
      shortageConsent: zBool,
      note: zOptText(500),
    }),
  },
  async (input, ctx, tx) => {
    const check = await createProductionCheck(tx, ctx, {
      branchId: input.branchId,
      date: input.date,
      counts: input.items,
      defects: input.defectsJson,
      responsibleId: input.responsibleId,
      shortageCharge: input.shortageAmount ? { amount: input.shortageAmount, consent: input.shortageConsent } : null,
      note: input.note,
    });
    await audit(tx, ctx, "create", "production_check", check.id, { number: check.number, date: check.date, varianceCost: check.varianceCost });
    return { id: check.id };
  },
);
