type Sub = {
  status: "trialing" | "active" | "past_due" | "canceled" | "expired";
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
} | null | undefined;

const DAY = 86_400_000;
/** Days of grace after a paid period ends before the account becomes read-only. */
export const GRACE_DAYS = 3;

export function subscriptionState(sub: Sub, now = new Date()) {
  if (!sub) return { status: "expired" as const, readOnly: true, daysLeft: 0, endsAt: null as Date | null };
  const endsAt = sub.status === "trialing" ? sub.trialEndsAt : sub.currentPeriodEnd;
  const msLeft = endsAt ? endsAt.getTime() - now.getTime() : -1;
  const daysLeft = Math.max(0, Math.ceil(msLeft / DAY));
  let status = sub.status;
  if ((status === "trialing" || status === "active" || status === "canceled") && msLeft < 0) {
    status = status === "active" && msLeft > -GRACE_DAYS * DAY ? "past_due" : "expired";
  }
  const readOnly = status === "expired";
  return { status, readOnly, daysLeft, endsAt };
}
