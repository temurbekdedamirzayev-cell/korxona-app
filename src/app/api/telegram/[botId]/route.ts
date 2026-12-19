import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleUpdate } from "@/lib/services/telegram";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Telegram webhook. Authenticated by the per-bot secret Telegram echoes in a header. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/telegram/[botId]">) {
  const { botId } = await ctx.params;
  if (!z.string().uuid().safeParse(botId).success) return new Response(null, { status: 404 });
  if (!rateLimit(`tg:${botId}`, 120, 60_000)) return new Response(null, { status: 429 });
  let update: unknown;
  try {
    update = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  try {
    const r = await handleUpdate(botId, req.headers.get("x-telegram-bot-api-secret-token"), update as Parameters<typeof handleUpdate>[2]);
    return new Response(null, { status: r.status });
  } catch (e) {
    console.error("[telegram.webhook]", e);
    // 200 so Telegram does not retry a poison update forever
    return new Response(null, { status: 200 });
  }
}
