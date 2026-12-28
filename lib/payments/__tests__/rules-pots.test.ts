import { describe, expect, it } from "vitest";

import {
  STROOP_SCALE,
  floorToStroops,
  splitAmountAcrossOpenPots,
} from "@/lib/payments/rules";

const POTS = [
  { id: "pot-b", name: "Policing", revenueFraction: 0.25 },
  { id: "pot-a", name: "Planter / Verifier", revenueFraction: 0.5 },
  { id: "pot-c", revenueFraction: 0.25 },
] as const;

function toStroops(amountPi: number): number {
  return Math.round(amountPi * STROOP_SCALE);
}

function totalStroops(amountPi: number): number {
  return Math.round(floorToStroops(amountPi) * STROOP_SCALE);
}

function sumAllocatedStroops(
  allocations: readonly Readonly<{ amountPi: number }>[],
): number {
  return allocations.reduce(
    (sum, allocation) => sum + toStroops(allocation.amountPi),
    0,
  );
}

describe("splitAmountAcrossOpenPots — exact stroop conservation", () => {
  it.each([0, 0.0000003, 1.2345679, 10, 0.29, 100 / 3])(
    "conserves every stroop for %p Pi",
    (amountPi) => {
      const allocations = splitAmountAcrossOpenPots(amountPi, POTS);

      expect(allocations.map((allocation) => allocation.id)).toEqual(
        POTS.map((pot) => pot.id),
      );
      expect(allocations.map((allocation) => allocation.name)).toEqual(
        POTS.map((pot) => ("name" in pot ? pot.name : undefined)),
      );
      expect(sumAllocatedStroops(allocations)).toBe(totalStroops(amountPi));
      for (const allocation of allocations) {
        expect(Number.isFinite(allocation.amountPi)).toBe(true);
        expect(allocation.amountPi).toBeGreaterThanOrEqual(0);
      }
    },
  );

  it("splits an ordinary amount proportionally in stroops", () => {
    const allocations = splitAmountAcrossOpenPots(10, POTS);

    expect(allocations).toEqual([
      { id: "pot-b", name: "Policing", amountPi: 2.5 },
      { id: "pot-a", name: "Planter / Verifier", amountPi: 5 },
      { id: "pot-c", amountPi: 2.5 },
    ]);
  });
});

describe("splitAmountAcrossOpenPots — dust routing", () => {
  it("routes remainder stroops to the highest-fraction pot", () => {
    const pots = [
      { id: "small", revenueFraction: 0.25 },
      { id: "large", revenueFraction: 0.5 },
      { id: "medium", revenueFraction: 0.25 },
    ];

    const allocations = splitAmountAcrossOpenPots(0.0000003, pots);

    expect(allocations).toEqual([
      { id: "small", amountPi: 0 },
      { id: "large", amountPi: 0.0000003 },
      { id: "medium", amountPi: 0 },
    ]);
  });

  it("breaks equal-fraction ties deterministically by id ascending", () => {
    const pots = [
      { id: "pot-z", revenueFraction: 0.5 },
      { id: "pot-a", revenueFraction: 0.5 },
    ];

    const allocations = splitAmountAcrossOpenPots(0.0000001, pots);

    expect(allocations).toEqual([
      { id: "pot-z", amountPi: 0 },
      { id: "pot-a", amountPi: 0.0000001 },
    ]);
  });

  it("routes a single remainder stroop to the highest fraction", () => {
    const pots = [
      { id: "a", revenueFraction: 0.3 },
      { id: "b", revenueFraction: 0.3 },
      { id: "c", revenueFraction: 0.4 },
    ];

    const allocations = splitAmountAcrossOpenPots(0.1234567, pots);

    expect(allocations).toEqual([
      { id: "a", amountPi: 0.037037 },
      { id: "b", amountPi: 0.037037 },
      { id: "c", amountPi: 0.0493827 },
    ]);
    expect(sumAllocatedStroops(allocations)).toBe(1_234_567);
  });

  it("accepts fractions that sum within 1e-6 and still conserves stroops", () => {
    const slightlyOver = splitAmountAcrossOpenPots(1, [
      { id: "a", revenueFraction: 0.5000004 },
      { id: "b", revenueFraction: 0.5 },
    ]);
    expect(sumAllocatedStroops(slightlyOver)).toBe(10_000_000);

    const slightlyUnder = splitAmountAcrossOpenPots(1, [
      { id: "a", revenueFraction: 0.4999996 },
      { id: "b", revenueFraction: 0.5 },
    ]);
    expect(sumAllocatedStroops(slightlyUnder)).toBe(10_000_000);
  });
});

describe("splitAmountAcrossOpenPots — input validation", () => {
  it("rejects an empty pot list", () => {
    expect(() => splitAmountAcrossOpenPots(1, [])).toThrow(/pot/i);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects invalid amount %p",
    (amountPi) => {
      expect(() => splitAmountAcrossOpenPots(amountPi, POTS)).toThrow(
        /amount/i,
      );
    },
  );

  it.each([
    ["sum below 1", 0.95],
    ["sum above 1", 1.05],
  ])("rejects fractions with %s", (_label, sum) => {
    expect(() =>
      splitAmountAcrossOpenPots(10, [
        { id: "a", revenueFraction: sum },
      ]),
    ).toThrow(/fraction|sum/i);
  });

  it("rejects negative and non-finite fractions even when they sum to 1", () => {
    expect(() =>
      splitAmountAcrossOpenPots(10, [
        { id: "a", revenueFraction: 1.2 },
        { id: "b", revenueFraction: -0.2 },
      ]),
    ).toThrow(/fraction/i);

    expect(() =>
      splitAmountAcrossOpenPots(10, [
        { id: "a", revenueFraction: Number.NaN },
        { id: "b", revenueFraction: 1 },
      ]),
    ).toThrow(/fraction/i);

    expect(() =>
      splitAmountAcrossOpenPots(10, [
        { id: "a", revenueFraction: Number.POSITIVE_INFINITY },
        { id: "b", revenueFraction: 0 },
      ]),
    ).toThrow(/fraction/i);
  });
});
