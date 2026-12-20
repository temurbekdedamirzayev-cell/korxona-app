import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withSystem, type Tx } from "@/db";
import { getCurrentUser } from "@/lib/auth/context";
import { clientIp } from "@/lib/auth/session";
import { AppError, translate } from "@/lib/errors";
import { getT } from "@/lib/i18n/server";
import { audit } from "@/lib/services/audit";
import { formToObject, type ActionResult } from "@/lib/action";

/** Super-admin mutation: platform-wide (RLS bypass), audited, validated. */
export function adminAction<S extends z.ZodType>(
  name: string,
  schema: S,
  handler: (input: z.infer<S>, tx: Tx) => Promise<{ companyId?: string | null; entityId?: string } | void>,
) {
  return async (_prev: ActionResult | null, fd: FormData): Promise<ActionResult> => {
    const t = await getT();
    const user = await getCurrentUser();
    if (!user?.isSuperAdmin) return { ok: false, error: t.errors.forbidden };
    const parsed = schema.safeParse(formToObject(fd));
    if (!parsed.success) return { ok: false, error: t.errors.validation };
    try {
      const ip = await clientIp();
      await withSystem(async (tx) => {
        const r = (await handler(parsed.data, tx)) || {};
        await audit(tx, { companyId: r.companyId ?? null, userId: user.id, ip }, `admin.${name}`, "platform", r.entityId, parsed.data);
      });
      revalidatePath("/admin", "layout");
      return { ok: true, message: t.common.saved };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: translate(t, e.key) };
      console.error("[admin]", e);
      return { ok: false, error: t.errors.generic };
    }
  };
}
