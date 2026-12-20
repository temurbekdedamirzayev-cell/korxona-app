import type { NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { schema, withSystem } from "@/db";
import { safeEqual } from "@/lib/crypto";
import { audit } from "@/lib/services/audit";
import { markPaymentPaid } from "@/lib/services/billing";

export const dynamic = "force-dynamic";

const Body = z.object({ paymentId: z.string().uuid(), status: z.enum(["paid", "failed"]), ref: z.string().max(200).optional() });

/**
 * Generic payment webhook. A concrete provider (Payme, Click, Stripe…) gets an
 * adapter that verifies its own signature format and maps to {paymentId,status,ref}.
 * The reference adapter expects `X-Signature: hex(HMAC-SHA256(body, BILLING_WEBHOOK_SECRET))`.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/billing/webhook/[provider]">) {
  const { provider } = await ctx.params;
  const secret = process.env.BILLING_WEBHOOK_SECRET;
  if (!secret) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  if (!safeEqual(req.headers.get("x-signature") ?? "", expected)) return new Response("bad signature", { status: 401 });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return new Response("bad request", { status: 400 });
  const { paymentId, status, ref } = parsed.data;

  await withSystem(async (tx) => {
    const [p] = await tx.select().from(schema.billingPayments).where(eq(schema.billingPayments.id, paymentId));
    if (!p || p.provider !== provider) return;
    if (status === "paid") await markPaymentPaid(tx, paymentId, ref);
    else if (p.status === "pending") await tx.update(schema.billingPayments).set({ status: "failed" }).where(eq(schema.billingPayments.id, paymentId));
    await audit(tx, { companyId: p.companyId, userId: null }, `billing.webhook.${status}`, "billing_payment", paymentId, { provider, ref });
  });
  return Response.json({ ok: true });
}
