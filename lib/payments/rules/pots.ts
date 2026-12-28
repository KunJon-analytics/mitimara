import { STROOP_SCALE, floorToStroops } from "./u2a";

export type OpenPotSplitInput = Readonly<{
  id: string;
  name?: string;
  revenueFraction: number;
}>;

export type OpenPotAllocation = Readonly<{
  id: string;
  name?: string;
  amountPi: number;
}>;

const FRACTION_SUM_TOLERANCE = 1e-6;

/**
 * Splits an amount of Pi across the open pots using stroop-exact integer
 * accounting. Every stroop of the floored amount is assigned exactly once;
 * remainder stroops are routed to the highest-fraction pot (ties broken by
 * id ascending) so conservation holds regardless of float fractions.
 */
export function splitAmountAcrossOpenPots(
  amountPi: number,
  pots: readonly OpenPotSplitInput[],
): ReadonlyArray<OpenPotAllocation> {
  if (pots.length === 0) {
    throw new Error("Cannot split amount across zero open pots");
  }
  if (!Number.isFinite(amountPi) || amountPi < 0) {
    throw new Error("Amount to split must be a finite non-negative number");
  }

  let fractionSum = 0;
  for (const pot of pots) {
    if (
      !Number.isFinite(pot.revenueFraction) ||
      pot.revenueFraction < 0
    ) {
      throw new Error(
        `Pot "${pot.id}" revenue fraction must be a finite non-negative number`,
      );
    }
    fractionSum += pot.revenueFraction;
  }
  if (Math.abs(fractionSum - 1) > FRACTION_SUM_TOLERANCE) {
    throw new Error(
      `Open pot revenue fractions must sum to 1 (±${FRACTION_SUM_TOLERANCE}), received ${fractionSum}`,
    );
  }

  const totalStroops = Math.round(floorToStroops(amountPi) * STROOP_SCALE);
  const potStroops = pots.map((pot) =>
    Math.floor(totalStroops * pot.revenueFraction),
  );
  const baseSumStroops = potStroops.reduce((sum, value) => sum + value, 0);
  const remainderStroops = totalStroops - baseSumStroops;

  const priorityOrder = pots
    .map((pot, index) => ({
      index,
      fraction: pot.revenueFraction,
      id: pot.id,
    }))
    .sort((a, b) => {
      if (b.fraction !== a.fraction) {
        return b.fraction - a.fraction;
      }
      if (a.id === b.id) {
        return a.index - b.index;
      }
      return a.id < b.id ? -1 : 1;
    });

  if (remainderStroops > 0) {
    const winner = priorityOrder[0];
    potStroops[winner.index] += remainderStroops;
  } else if (remainderStroops < 0) {
    // Fractions can sum slightly above 1 within tolerance; absorb the excess
    // from the highest-fraction pots so totals stay exact and non-negative.
    let excess = -remainderStroops;
    for (const entry of priorityOrder) {
      if (excess <= 0) {
        break;
      }
      const take = Math.min(potStroops[entry.index], excess);
      potStroops[entry.index] -= take;
      excess -= take;
    }
  }

  return pots.map((pot, index) => ({
    id: pot.id,
    ...(pot.name === undefined ? {} : { name: pot.name }),
    amountPi: potStroops[index] / STROOP_SCALE,
  }));
}
