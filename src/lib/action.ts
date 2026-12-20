import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant, type Tx } from "@/db";
import { getCompanyContext, type CompanyContext } from "@/lib/auth/context";
import { clientIp } from "@/lib/auth/session";
import type { Permission } from "@/lib/auth/permissions";
import { AppError, translate } from "@/lib/errors";
import { getT } from "@/lib/i18n/server";

export type ActionResult<T = unknown> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type ActionCtx = CompanyContext & { ip: string | null };

/** FormData → plain object. Fields named `items` (or ending in Json) are JSON-decoded. */
export function formToObject(fd: FormData) {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (typeof v !== "string") continue;
    if (k === "items" || k.endsWith("Json")) {
      try {
        obj[k] = JSON.parse(v);
      } catch {
        obj[k] = [];
      }
    } else {
      obj[k] = v;
    }
  }
  return obj;
}

type Opts<S extends z.ZodType> = {
  permission: Permission;
  schema: S;
  /** mutations are blocked when the subscription has expired (default true) */
  write?: boolean;
  revalidate?: string;
};

/**
 * Wraps a tenant mutation: auth → permission → subscription gate → zod validation
 * → RLS-scoped transaction → error translation → cache revalidation.
 */
export function tenantAction<S extends z.ZodType, R = unknown>(
  opts: Opts<S>,
  handler: (input: z.infer<S>, ctx: ActionCtx, tx: Tx) => Promise<R | ActionResult<R>>,
) {
  return async (_prev: ActionResult<R> | null, formData: FormData): Promise<ActionResult<R>> => {
    const t = await getT();
    try {
      const ctx = await getCompanyContext();
      if (!ctx.permissions.has(opts.permission)) return { ok: false, error: t.errors.forbidden };
      if (opts.write !== false && ctx.readOnly) return { ok: false, error: t.errors.readOnly };

      const parsed = opts.schema.safeParse(formToObject(formData));
      if (!parsed.success) {
        const fieldErrors: Record<string, string[]> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path.join(".") || "_";
          (fieldErrors[key] ??= []).push(issue.message);
        }
        return { ok: false, error: t.errors.validation, fieldErrors };
      }

      const actx: ActionCtx = { ...ctx, ip: await clientIp() };
      const out = await withTenant(ctx.companyId, (tx) => handler(parsed.data, actx, tx));
      revalidatePath(opts.revalidate ?? "/", "layout");
      if (out && typeof out === "object" && "ok" in (out as object)) return out as ActionResult<R>;
      return { ok: true, message: t.common.saved, data: out as R };
    } catch (e) {
      if (e instanceof AppError) {
        const msg = translate(t, e.key);
        return { ok: false, error: e.detail ? `${msg}: ${e.detail}` : msg };
      }
      if (e && typeof e === "object" && "digest" in e) throw e; // redirect()/notFound()
      console.error("[action]", e);
      return { ok: false, error: t.errors.generic };
    }
  };
}

// zod helpers for form fields
export const zId = z.string().uuid();
export const zOptId = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .pipe(z.string().uuid().nullable());
export const zText = (max = 200) => z.string().trim().min(1).max(max);
export const zOptText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** accepts "1 250 000,50" / "1,250,000.50" */
export const zNum = z.preprocess((v) => {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return v;
  const s = v.replace(/\s/g, "").replace(/,(?=\d{1,2}$)/, ".").replace(/,/g, "");
  return s === "" ? undefined : Number(s);
}, z.number().finite());
export const zPos = zNum.pipe(z.number().positive());
export const zNonNeg = zNum.pipe(z.number().min(0));
/** empty field → null, otherwise a number ≥ 0 */
export const zOptNonNeg = z.preprocess((v) => (v === "" || v == null ? null : v), zNonNeg.nullable());
export const zOptInt = z.preprocess((v) => (v === "" || v == null ? null : v), zNum.pipe(z.number().int().min(0).max(3650)).nullable());
export const zCurrency = z.string().regex(/^[A-Z]{3}$/);
export const zBool = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
