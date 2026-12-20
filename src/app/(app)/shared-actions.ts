"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { schema, withTenant } from "@/db";
import { getCompanyContext } from "@/lib/auth/context";

export async function markNotificationsRead() {
  const ctx = await getCompanyContext();
  await withTenant(ctx.companyId, (tx) =>
    tx
      .update(schema.notifications)
      .set({ isRead: true })
      .where(and(eq(schema.notifications.companyId, ctx.companyId), eq(schema.notifications.isRead, false))),
  );
  revalidatePath("/", "layout");
}
