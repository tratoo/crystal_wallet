import type { Plan, Portfolio } from "./types";

export interface Rebalance {
  action: "buy" | "sell" | "hold";
  /** Bitcoin's share of net worth, in percent. */
  weightPct: number;
  /** Trade that lands exactly on target. Positive buys, negative sells. */
  tradeUsd: number;
  tradeBtc: number;
  /** Bitcoin prices at which the band is crossed if nothing else moves. */
  buyBelow: number | null;
  sellAbove: number | null;
  /** Part of the trade that wallets can't cover without unwinding a position. */
  shortfallUsd: number;
}

/**
 * Swapping between bitcoin and stablecoins leaves net worth unchanged, so the
 * trade that restores the target is simply target × net worth − current bitcoin.
 */
export function rebalance(
  p: Pick<Portfolio, "netWorth" | "btcPrice" | "exposure" | "liquid">,
  plan: Pick<Plan, "targetPct" | "bandPct" | "minTradeUsd">,
): Rebalance | null {
  if (!p.btcPrice || p.netWorth <= 0) return null;
  const btc = p.exposure.BTC;
  const rest = p.netWorth - btc;
  const weightPct = (btc / p.netWorth) * 100;
  const tradeUsd = (plan.targetPct / 100) * p.netWorth - btc;
  const outside = Math.abs(weightPct - plan.targetPct) > plan.bandPct;
  const action =
    outside && Math.abs(tradeUsd) >= plan.minTradeUsd ? (tradeUsd > 0 ? "buy" : "sell") : "hold";

  // weight(p) = B·p / (B·p + rest), solved for p. Needs both sides positive.
  const priceAt = (pct: number) => {
    const w = pct / 100;
    if (btc <= 0 || rest <= 0 || w <= 0 || w >= 1) return null;
    return (p.btcPrice! * w * rest) / (btc * (1 - w));
  };
  const available = tradeUsd > 0 ? p.liquid.stable : p.liquid.btc;
  return {
    action,
    weightPct,
    tradeUsd,
    tradeBtc: tradeUsd / p.btcPrice,
    buyBelow: priceAt(plan.targetPct - plan.bandPct),
    sellAbove: priceAt(plan.targetPct + plan.bandPct),
    shortfallUsd: Math.max(0, Math.abs(tradeUsd) - available),
  };
}
