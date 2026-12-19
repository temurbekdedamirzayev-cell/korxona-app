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

import { crossRates } from "@/lib/services/rates";
import { formatRate } from "@/lib/money";

describe("crossRates", () => {
  const cbu = [
    { currency: "USD", rate: 12650, date: "2026-12-19" },
    { currency: "EUR", rate: 13800, date: "2026-12-19" },
  ];
  it("keeps UZS-based rates for a UZS company", () => expect(crossRates(cbu, "UZS")).toBe(cbu));
  it("re-expresses rates for a USD company, including UZS", () => {
    const r = Object.fromEntries(crossRates(cbu, "USD").map((x) => [x.currency, x.rate]));
    expect(r.UZS).toBeCloseTo(1 / 12650, 12);
    expect(r.EUR).toBeCloseTo(13800 / 12650, 10);
    expect(r.USD).toBeUndefined();
  });
  it("returns nothing when CBU has no rate for the base", () => expect(crossRates(cbu, "XYZ")).toEqual([]));
});

describe("formatRate", () => {
  it("shows tiny rates with significant digits", () => expect(formatRate(1 / 12650, "en")).toBe("0.0000790514"));
  it("shows normal rates with 4 decimals", () => expect(formatRate(12650.123456, "en")).toBe("12,650.1235"));
});
