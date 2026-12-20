import { describe, expect, it } from "vitest";
import { parseAmount, parseCommandRules } from "@/lib/services/ai";

describe("parseAmount", () => {
  it.each([
    ["250 000", 250_000],
    ["1.5mln", 1_500_000],
    ["1,2 млн", 1_200_000],
    ["200 ming", 200_000],
    ["2k", 2_000],
    ["1 250 000.50", 1_250_000.5],
    ["12,000,000", 12_000_000],
    ["2 mlrd", 2_000_000_000],
  ])("%s → %d", (input, expected) => expect(parseAmount(input)).toBe(expected));

  it("does not treat units as multipliers", () => {
    expect(parseAmount("100 kg")).toBe(100);
  });
  it("returns null without digits", () => expect(parseAmount("taksi")).toBeNull());
});

describe("parseCommandRules", () => {
  it("expense in Uzbek", () => {
    expect(parseCommandRules("chiqim 150000 taksi")).toMatchObject({ intent: "add_transaction", type: "expense", amount: 150_000, description: "taksi" });
  });
  it("income in Russian with multiplier", () => {
    expect(parseCommandRules("приход 2.5млн услуги")).toMatchObject({ intent: "add_transaction", type: "income", amount: 2_500_000 });
  });
  it("detects currency", () => {
    expect(parseCommandRules("chiqim 100$ reklama")).toMatchObject({ currency: "USD", amount: 100 });
  });
  it("report periods", () => {
    expect(parseCommandRules("/hisobot hafta")).toEqual({ intent: "report", period: "week" });
    expect(parseCommandRules("/hisobot")).toEqual({ intent: "report", period: "month" });
  });
  it("balance and stock", () => {
    expect(parseCommandRules("/balans")).toEqual({ intent: "balance" });
    expect(parseCommandRules("/qoldiq stul")).toEqual({ intent: "stock", query: "stul" });
  });
  it("falls back to a question", () => {
    expect(parseCommandRules("bu oy natijalar qanday?").intent).toBe("question");
  });
});

describe("parseCommandRules — more currencies", () => {
  it.each([
    ["expense 2500 aed customs service", "AED", "customs service"],
    ["доход 900000 тенге комиссия", "KZT", "комиссия"],
    ["chiqim 300 yuan namuna", "CNY", "namuna"],
    ["chiqim 120 000 so'm taksi", "UZS", "taksi"],
  ])("%s", (text, currency, description) => {
    expect(parseCommandRules(text)).toMatchObject({ intent: "add_transaction", currency, description });
  });
});

describe("parseCommandRules — Cyrillic descriptions", () => {
  it("strips Russian verbs", () => {
    expect(parseCommandRules("расход 2.5 млн газ")).toMatchObject({ type: "expense", amount: 2_500_000, description: "газ" });
    expect(parseCommandRules("оплатили 300 000 интернет")).toMatchObject({ type: "expense", description: "интернет" });
  });
});
