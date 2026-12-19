import type { NextRequest } from "next/server";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { schema, withSystem } from "@/db";
import { safeEqual } from "@/lib/crypto";
import { GRACE_DAYS } from "@/lib/services/billing-state";
import { sendScheduledReports } from "@/lib/services/telegram";

export const dynamic = "force-dynamic";

/**
 * Daily housekeeping. Call once a day (e.g. Vercel Cron / systemd timer) with
 * `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("unauthorized", { status: 401 });

  const now = new Date();
  const graceCut = new Date(now.getTime() - GRACE_DAYS * 86_400_000);
  const expired = await withSystem(async (tx) => {
    const a = await tx
      .update(schema.subscriptions)
      .set({ status: "expired", updatedAt: now })
      .where(and(eq(schema.subscriptions.status, "trialing"), lt(schema.subscriptions.trialEndsAt, now)))
      .returning({ id: schema.subscriptions.id });
    const b = await tx
      .update(schema.subscriptions)
      .set({ status: "expired", updatedAt: now })
      .where(and(inArray(schema.subscriptions.status, ["active", "past_due", "canceled"]), lt(schema.subscriptions.currentPeriodEnd, graceCut)))
      .returning({ id: schema.subscriptions.id });
    // stale sessions
    await tx.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now));
    await tx.delete(schema.notifications).where(sql`${schema.notifications.createdAt} < now() - interval '90 days'`);
    return a.length + b.length;
  });
  const reports = await sendScheduledReports();
  return Response.json({ ok: true, expired, reports });
}
