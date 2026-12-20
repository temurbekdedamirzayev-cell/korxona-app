import { describe, expect, it } from "vitest";
import { allocateCharges, chargeRemaining, deductionRoom } from "@/lib/services/charges";

const c = (id: string, amount: number, deducted = 0, cancelled = 0) => ({ id, amount: String(amount), deducted: String(deducted), cancelled: String(cancelled) });

describe("damage deductions (Labour Code art. 270)", () => {
  it("room is 50 % of the gross minus other deductions, never more than payable", () => {
    expect(deductionRoom(1000, 0, 1000)).toBe(500);
    expect(deductionRoom(1000, 300, 700)).toBe(200);
    expect(deductionRoom(1000, 600, 400)).toBe(0); // advances alone already took more than half
    expect(deductionRoom(1000, 0, 100)).toBe(100);
  });

  it("allocates oldest first and splits the last charge", () => {
    const { alloc, sum } = allocateCharges([c("a", 300), c("b", 400), c("c", 100)], 500);
    expect(alloc.map((x) => [x.charge.id, x.amount])).toEqual([["a", 300], ["b", 200]]);
    expect(sum).toBe(500);
  });

  it("only what is still open counts", () => {
    expect(chargeRemaining(c("a", 300, 100, 50))).toBe(150);
    const { alloc } = allocateCharges([c("a", 300, 300), c("b", 200, 0, 200), c("c", 80)], 500);
    expect(alloc.map((x) => [x.charge.id, x.amount])).toEqual([["c", 80]]);
  });

  it("no room, nothing deducted", () => {
    expect(allocateCharges([c("a", 300)], 0).sum).toBe(0);
  });
});
