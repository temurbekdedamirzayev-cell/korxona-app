import { describe, expect, it } from "vitest";
import { subscriptionState, GRACE_DAYS } from "@/lib/services/billing-state";
import { computeGross } from "@/lib/services/payroll";

const DAY = 86_400_000;
const now = new Date("2026-06-15T12:00:00Z");
const at = (days: number) => new Date(now.getTime() + days * DAY);

describe("subscriptionState", () => {
  it("no subscription is read-only", () => expect(subscriptionState(null, now).readOnly).toBe(true));
  it("running trial", () => {
    const s = subscriptionState({ status: "trialing", trialEndsAt: at(5), currentPeriodEnd: null }, now);
    expect(s).toMatchObject({ status: "trialing", readOnly: false, daysLeft: 5 });
  });
  it("trial over → expired", () => {
    expect(subscriptionState({ status: "trialing", trialEndsAt: at(-1), currentPeriodEnd: null }, now)).toMatchObject({ status: "expired", readOnly: true });
  });
  it("paid period ended within grace → past_due but writable", () => {
    const s = subscriptionState({ status: "active", trialEndsAt: null, currentPeriodEnd: at(-(GRACE_DAYS - 1)) }, now);
    expect(s).toMatchObject({ status: "past_due", readOnly: false });
  });
  it("after grace → expired", () => {
    expect(subscriptionState({ status: "active", trialEndsAt: null, currentPeriodEnd: at(-(GRACE_DAYS + 1)) }, now).readOnly).toBe(true);
  });
});

describe("computeGross", () => {
  it("monthly salary prorated by days", () => {
    expect(computeGross({ salaryType: "monthly", salaryAmount: 6_000_000, daysWorked: 11, workingDays: 22, bonus: 0 })).toBe(3_000_000);
  });
  it("monthly salary capped at working days", () => {
    expect(computeGross({ salaryType: "monthly", salaryAmount: 6_000_000, daysWorked: 30, workingDays: 22, bonus: 500_000 })).toBe(6_500_000);
  });
  it("daily rate × days + bonus", () => {
    expect(computeGross({ salaryType: "daily", salaryAmount: 250_000, daysWorked: 20, workingDays: 22, bonus: 100_000 })).toBe(5_100_000);
  });
});
