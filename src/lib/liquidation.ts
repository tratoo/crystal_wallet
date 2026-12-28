import type { Leg } from "./types";

export interface Liquidation {
  /** Collateral value at which liquidation starts, if the debt's value holds. */
  collateralUsd: number;
  /** How far the collateral is above that, in percent. */
  dropPct: number;
  /** Debt as a percentage of collateral, now and where liquidation starts. */
  borrowedPct: number;
  limitPct: number;
  /** The one token price that decides it, when there is just one. */
  price: { symbol: string; now: number; at: number } | null;
}

const DUST_USD = 1;

/**
 * Health is collateral (weighted by the market's limits) over debt, and
 * liquidation starts at 1. So collateral can shrink to 1/health of its value,
 * or debt can grow to health times its value.
 *
 * With several volatile tokens the price depends on how each one moves, so no
 * single price is given.
 */
export function liquidation(health: number | null, supplied: Leg[], borrowed: Leg[]): Liquidation | null {
  if (health === null || health <= 0) return null;
  const collateral = supplied.reduce((t, l) => t + l.usd, 0);
  if (collateral <= 0) return null;

  const held = supplied.filter((l) => l.usd >= DUST_USD);
  const owed = borrowed.filter((l) => l.usd >= DUST_USD);
  const stable = (l: Leg) => l.family === "STABLE";
  const at = (leg: Leg, factor: number) =>
    leg.price === null ? null : { symbol: leg.symbol, now: leg.price, at: leg.price * factor };

  let price: Liquidation["price"] = null;
  if (held.length === 1 && !stable(held[0]) && owed.length > 0 && owed.every(stable)) price = at(held[0], 1 / health);
  else if (owed.length === 1 && !stable(owed[0]) && held.length > 0 && held.every(stable)) price = at(owed[0], health);

  const borrowedPct = (borrowed.reduce((t, l) => t + l.usd, 0) / collateral) * 100;
  return {
    collateralUsd: collateral / health,
    dropPct: (1 - 1 / health) * 100,
    borrowedPct,
    limitPct: borrowedPct * health,
    price,
  };
}
