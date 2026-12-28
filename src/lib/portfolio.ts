import type { Family, Holding, Interest, Leg, Loan, Portfolio, Position, RawLeg, Section, WalletRef } from "./types";

export type Prices = Record<string, number>;

export const SPOT_IDS: Partial<Record<Family, string>> = {
  BTC: "coingecko:bitcoin",
  ETH: "coingecko:ethereum",
  SOL: "coingecko:solana",
};

function yearlyInterest(positions: Position[]): Interest {
  const at = (kind: Position["kind"]) => {
    const known = positions.filter((p) => p.kind === kind && p.apy !== undefined);
    const base = known.reduce((t, p) => t + p.usd, 0);
    const usd = known.reduce((t, p) => t + p.usd * p.apy!, 0);
    return { usd, rate: base > 0 ? usd / base : null };
  };
  const earned = at("supplied");
  const paid = at("borrowed");
  return { earnedRate: earned.rate, earnedUsd: earned.usd, paidRate: paid.rate, paidUsd: paid.usd };
}

export function buildPortfolio(
  data: { wallet: WalletRef; sections: Section[] }[],
  prices: Prices,
): Portfolio {
  const unpriced = new Set<string>();
  const priceLeg = ({ fallbackPrice, ...leg }: RawLeg): Leg => {
    const price = prices[leg.priceId] ?? fallbackPrice ?? null;
    if (price === null && !leg.unverified && leg.amount > 0) unpriced.add(leg.symbol);
    return { ...leg, price, usd: price === null ? 0 : leg.amount * price };
  };
  const sum = (legs: Leg[]) => legs.reduce((t, l) => t + l.usd, 0);

  const positions: Position[] = [];
  const loans: Loan[] = [];
  for (const { wallet, sections } of data) {
    for (const section of sections) {
      const own: Position[] = section.positions.map((raw) => {
        const legs = raw.legs.map(priceLeg);
        const fees = (raw.fees ?? []).map(priceLeg);
        return { ...raw, walletId: wallet.id, legs, fees, usd: sum(legs) + sum(fees) };
      });
      positions.push(...own);
      for (const loan of section.loans) {
        const total = (kind: Position["kind"]) =>
          own.filter((p) => p.loanId === loan.id && p.kind === kind).reduce((t, p) => t + p.usd, 0);
        loans.push({
          ...loan,
          walletId: wallet.id,
          collateralUsd: total("supplied"),
          debtUsd: total("borrowed"),
        });
      }
    }
  }

  const exposure: Portfolio["exposure"] = { BTC: 0, ETH: 0, SOL: 0, STABLE: 0, OTHER: 0 };
  const byKind: Portfolio["byKind"] = { wallet: 0, staked: 0, supplied: 0, borrowed: 0, pool: 0 };
  const liquid = { btc: 0, stable: 0 };
  const perWallet: Portfolio["perWallet"] = {};
  const holdings = new Map<string, Holding>();
  let netWorth = 0;
  let uncollectedFees = 0;

  for (const { wallet } of data) perWallet[wallet.id] = 0;
  for (const p of positions) {
    const sign = p.kind === "borrowed" ? -1 : 1;
    byKind[p.kind] += p.usd;
    netWorth += sign * p.usd;
    perWallet[p.walletId] += sign * p.usd;
    uncollectedFees += sum(p.fees);
    for (const leg of [...p.legs, ...p.fees]) {
      exposure[leg.family] += sign * leg.usd;
      if (p.kind === "wallet" && leg.family === "BTC") liquid.btc += leg.usd;
      if (p.kind === "wallet" && leg.family === "STABLE") liquid.stable += leg.usd;
      // USDC on Base and on Ethereum are one holding; unverified lookalikes stay apart.
      const key = leg.unverified ? leg.priceId : leg.symbol.toUpperCase();
      const h = holdings.get(key);
      if (h) {
        h.amount += sign * leg.amount;
        h.usd += sign * leg.usd;
      } else {
        holdings.set(key, {
          key,
          priceId: leg.priceId,
          symbol: leg.symbol,
          family: leg.family,
          amount: sign * leg.amount,
          price: leg.price,
          usd: sign * leg.usd,
        });
      }
    }
  }

  const spot: Portfolio["spot"] = {};
  for (const [family, id] of Object.entries(SPOT_IDS)) {
    if (prices[id]) spot[family as Family] = prices[id];
  }

  return {
    netWorth,
    btcPrice: spot.BTC ?? null,
    exposure,
    spot,
    byKind,
    liquid,
    uncollectedFees,
    interest: yearlyInterest(positions),
    holdings: [...holdings.values()].sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd)),
    positions: positions.sort((a, b) => b.usd - a.usd),
    loans: loans.filter((l) => l.collateralUsd > 0 || l.debtUsd > 0),
    perWallet,
    unpriced: [...unpriced],
  };
}
