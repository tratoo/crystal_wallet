import { describe, expect, it } from "vitest";
import { conditions, dueAlerts } from "./alerts";
import { clmmPosition } from "./clmm";
import { familyOfSymbol } from "./families";
import { change, thin, totals, type Snapshot } from "./history";
import { liquidation } from "./liquidation";
import { buildPortfolio } from "./portfolio";
import { judge } from "./server/monitor";
import { rebalance } from "./rebalance";
import { buildRisk, cycles, LADDER, riskName, runningRank, scores, type RiskInput } from "./risk";
import type { Plan, RawLeg, RawPosition, Wallet } from "./types";

const plan: Plan = { active: true, targetPct: 50, bandPct: 5, minTradeUsd: 100, minHealth: 1.5 };
const wallet: Wallet = { id: 1, label: "w", address: "0x", kind: "evm" };
const prices = { btc: 50_000, usd: 1, "coingecko:bitcoin": 50_000 };
const btc = (amount: number): RawLeg => ({ priceId: "btc", symbol: "WBTC", amount, family: "BTC" });
const usd = (amount: number): RawLeg => ({ priceId: "usd", symbol: "USDC", amount, family: "STABLE" });
const pos = (kind: RawPosition["kind"], legs: RawLeg[], more: Partial<RawPosition> = {}): RawPosition => ({
  id: `${kind}${legs[0].symbol}`,
  kind,
  protocol: "Aave",
  chain: "ethereum",
  legs,
  ...more,
});
const build = (positions: RawPosition[], health: number | null = 2) =>
  buildPortfolio(
    [{ wallet, sections: [{ positions, loans: [{ id: "L", protocol: "Aave", chain: "ethereum", health }] }] }],
    prices,
  );

describe("portfolio", () => {
  it("subtracts debt from net worth and exposure", () => {
    const p = build([pos("supplied", [btc(1)], { loanId: "L" }), pos("borrowed", [usd(20_000)], { loanId: "L" })]);
    expect(p.netWorth).toBe(30_000);
    expect(p.exposure).toMatchObject({ BTC: 50_000, STABLE: -20_000 });
    expect(p.loans[0]).toMatchObject({ collateralUsd: 50_000, debtUsd: 20_000 });
  });
  it("weights interest rates by value", () => {
    const { interest } = build([
      pos("supplied", [btc(1)], { apy: 0.01 }),
      pos("supplied", [usd(50_000)], { apy: 0.03 }),
      pos("borrowed", [usd(20_000)], { apy: 0.05 }),
    ]);
    expect(interest.earnedRate).toBeCloseTo(0.02);
    expect(interest.earnedUsd).toBeCloseTo(2000);
    expect(interest).toMatchObject({ paidRate: 0.05, paidUsd: 1000 });
    expect(build([pos("wallet", [btc(1)])]).interest.paidRate).toBeNull();
  });
  it("counts both sides of a pool, and its fees", () => {
    const p = build([pos("pool", [btc(0.1), usd(5000)], { fees: [usd(10)] })]);
    expect(p.netWorth).toBe(10_010);
    expect(p.exposure.BTC).toBe(5000);
    expect(p.uncollectedFees).toBe(10);
  });
  it("reports verified tokens without a price but tolerates unverified ones", () => {
    const x: RawLeg = { priceId: "x", symbol: "X", amount: 1, family: "OTHER" };
    expect(build([pos("wallet", [x])]).unpriced).toEqual(["X"]);
    expect(build([pos("wallet", [{ ...x, unverified: true }])]).unpriced).toEqual([]);
  });
});

describe("rebalance", () => {
  it("sells down to target when bitcoin is overweight", () => {
    const r = rebalance(build([pos("wallet", [btc(1.4)]), pos("wallet", [usd(30_000)])]), plan)!;
    expect(r.action).toBe("sell");
    expect(r.weightPct).toBeCloseTo(70);
    expect(r.tradeUsd).toBeCloseTo(-20_000);
    expect(r.tradeBtc).toBeCloseTo(-0.4);
  });
  it("buys when underweight and says how much stablecoin is missing", () => {
    const r = rebalance(build([pos("wallet", [btc(0.2)]), pos("supplied", [usd(90_000)])]), plan)!;
    expect(r).toMatchObject({ action: "buy", shortfallUsd: 40_000 });
  });
  it("holds inside the band and below the smallest trade", () => {
    expect(rebalance(build([pos("wallet", [btc(1.04)]), pos("wallet", [usd(50_000)])]), plan)!.action).toBe("hold");
    expect(rebalance(build([pos("wallet", [usd(50)])]), plan)!.action).toBe("hold");
  });
  it("gives trigger prices that land exactly on the band", () => {
    const r = rebalance(build([pos("wallet", [btc(1)]), pos("wallet", [usd(50_000)])]), plan)!;
    const weightAt = (price: number) => (price / (price + 50_000)) * 100;
    expect(weightAt(r.sellAbove!)).toBeCloseTo(55);
    expect(weightAt(r.buyBelow!)).toBeCloseTo(45);
  });
  it("has no answer when debts exceed assets", () => {
    expect(rebalance(build([pos("borrowed", [usd(5)])]), plan)).toBeNull();
  });
});

describe("alerts", () => {
  const heavy = build([pos("wallet", [btc(1.4)]), pos("wallet", [usd(30_000)])]);
  const H = 3_600_000;
  it("stays silent about trades until a plan is saved", () => {
    expect(conditions(heavy, { ...plan, active: false })).toEqual([]);
    expect(conditions(heavy, plan)[0].title).toBe("Sell 0.4 BTC");
  });
  it("alerts once, reminds after a day, and doesn't flap", () => {
    const c = conditions(heavy, plan);
    const first = dueAlerts(c, {}, 0);
    expect(first.alerts).toHaveLength(1);
    const second = dueAlerts(c, first.state, H);
    expect(second.alerts).toHaveLength(0);
    expect(dueAlerts(c, second.state, 24 * H).alerts).toHaveLength(1);
    const cleared = dueAlerts([], second.state, 2 * H);
    expect(dueAlerts(c, cleared.state, 3 * H).alerts).toHaveLength(0);
    expect(dueAlerts(c, cleared.state, 7 * H).alerts).toHaveLength(1);
  });
  it("escalates when a loan nears liquidation", () => {
    const loan = (h: number) =>
      conditions(
        build([pos("supplied", [btc(1)], { loanId: "L" }), pos("borrowed", [usd(20_000)], { loanId: "L" })], h),
        { ...plan, active: false },
      );
    expect(loan(2)).toEqual([]);
    const low = dueAlerts(loan(1.3), {}, 0);
    expect(low.alerts).toHaveLength(1);
    expect(dueAlerts(loan(1.05), low.state, H).alerts[0].title).toMatch(/liquidation/);
  });
});

describe("pools", () => {
  // Uniswap v3 whitepaper maths at price 1, range ±100 ticks.
  const base = { liquidity: 10n ** 24n, tickLower: -100, tickUpper: 100, decimals0: 18, decimals1: 18 };
  it("splits evenly at the middle and is one-sided outside", () => {
    const mid = clmmPosition({ ...base, sqrtPrice: 1 });
    expect(mid.amount0).toBeCloseTo(mid.amount1);
    expect(mid.range.inRange).toBe(true);
    const below = clmmPosition({ ...base, sqrtPrice: 0.9 });
    expect(below.amount1).toBe(0);
    expect(below.amount0).toBeGreaterThan(0);
    expect(below.range.inRange).toBe(false);
    expect(clmmPosition({ ...base, sqrtPrice: 1.1 }).amount0).toBe(0);
  });
});

it("classifies symbols", () => {
  const cases = {
    WBTC: "BTC", cbBTC: "BTC", tBTC: "BTC", LBTC: "BTC", wstETH: "ETH", weETH: "ETH", ETHx: "ETH", JITOSOL: "SOL",
    USDC: "STABLE", sUSDe: "STABLE", "USD₮0": "STABLE", DAI: "STABLE", "PT-sUSDE-1": "OTHER", LINK: "OTHER", EURC: "OTHER",
  };
  for (const [symbol, family] of Object.entries(cases)) expect(familyOfSymbol(symbol), symbol).toBe(family);
});

describe("history", () => {
  const DAY = 86_400_000;
  const now = 800 * DAY;
  it("doesn't count an added wallet as a gain", () => {
    const history: Snapshot[] = [
      { ts: now - 10 * DAY, worth: { 1: 100 } },
      { ts: now - 5 * DAY, worth: { 1: 110, 2: 1000 } },
    ];
    expect(change(history, { 1: 120, 2: 1010 }, 30, now)).toEqual({ usd: 30, since: now - 10 * DAY });
    expect(change(history.slice(1), { 1: 120 }, 4, now)).toBeNull();
    expect(totals(history, 0).map((p) => p.value)).toEqual([100, 1110]);
  });
  it("thins older readings and keeps the newest of each step", () => {
    const every5m = Array.from({ length: 24 }, (_, i) => ({ ts: now - 20 * DAY + i * 300_000, worth: { 1: i } }));
    expect(thin(every5m, now).map((s) => s.worth[1])).toEqual([11, 23]);
    const recent = every5m.map((s) => ({ ...s, ts: s.ts + 19 * DAY }));
    expect(thin(recent, now)).toHaveLength(24);
    expect(thin([{ ts: 0, worth: {} }], now)).toEqual([]);
  });
});

describe("server checks", () => {
  const heavy = build([pos("wallet", [btc(1.4)]), pos("wallet", [usd(30_000)])]);
  const start = { alertState: {}, failures: 0, pending: [], lastOk: null };
  const ok = { portfolio: heavy, problems: [] };
  const broken = { portfolio: heavy, problems: [{ walletId: 1, what: "Aave" }] };
  it("never suggests a trade from an incomplete reading, and says so once", () => {
    let state: Parameters<typeof judge>[0] = start;
    for (let i = 0; i < 5; i++) state = judge(state, plan, broken, i);
    expect(state.pending).toEqual([]);
    for (let i = 5; i < 20; i++) state = judge(state, plan, broken, i);
    expect(state.pending.map((p) => p.kind)).toEqual(["monitor"]);
    expect(state.lastOk).toBeNull();
  });
  it("alerts on a complete one and recovers", () => {
    const state = judge({ ...start, failures: 9 }, plan, ok, 5);
    expect(state).toMatchObject({ failures: 0, lastOk: 5 });
    expect(state.pending[0].title).toBe("Sell 0.4 BTC");
    expect(judge({ ...state, pending: [] }, plan, ok, 6).pending).toEqual([]);
  });
});

describe("liquidation", () => {
  const leg = (raw: RawLeg, price: number) => ({ ...raw, price, usd: raw.amount * price });
  const eth: RawLeg = { priceId: "eth", symbol: "WETH", amount: 10, family: "ETH" };
  it("gives the value and price where bitcoin collateral is liquidated", () => {
    const l = liquidation(2, [leg(btc(1), 50_000)], [leg(usd(20_000), 1)])!;
    expect(l).toEqual({
      collateralUsd: 25_000,
      dropPct: 50,
      borrowedPct: 40,
      limitPct: 80,
      price: { symbol: "WBTC", now: 50_000, at: 25_000 },
    });
  });
  it("gives a higher price when a volatile token is borrowed against stablecoins", () => {
    expect(liquidation(1.5, [leg(usd(30_000), 1)], [leg(eth, 1500)])!.price!.at).toBe(2250);
  });
  it("gives no single price when several volatile tokens decide it", () => {
    expect(liquidation(2, [leg(btc(1), 50_000), leg(eth, 1500)], [leg(usd(1), 1)])!.price).toBeNull();
    expect(liquidation(2, [leg(btc(1), 50_000)], [leg(eth, 1500)])).toMatchObject({ collateralUsd: 25_000, price: null });
  });
  it("has no answer without debt, and flags a loan already past the limit", () => {
    expect(liquidation(null, [leg(btc(1), 50_000)], [])).toBeNull();
    expect(liquidation(0.9, [leg(btc(1), 50_000)], [leg(usd(1), 1)])!.dropPct).toBeLessThan(0);
  });
});

describe("risk", () => {
  const DAY = 86_400_000;
  const points = (list: [number, number][]) => list.map(([score, price], i) => ({ ts: i * DAY, score, price }));
  it("ranks each value only against the past, sharing ties", () => {
    const values = Array.from({ length: 200 }, (_, i) => i);
    const ranks = runningRank([...values, 0, NaN, 100.5]);
    expect(ranks[178]).toBeNaN();
    expect(ranks[199]).toBe(1);
    expect(ranks[200]).toBeCloseTo(1.5 / 201);
    expect(ranks[201]).toBeNaN();
    expect(ranks[202]).toBeCloseTo(103 / 202);
    expect(runningRank(values)).toEqual(runningRank([...values, 5000]).slice(0, 200));
  });
  it("sells once per level and compares with holding", () => {
    const [c, now] = cycles(points([[0.1, 100], [0.55, 200], [0.45, 150], [0.52, 180], [0.61, 300], [0.1, 100], [0.3, 120]]));
    expect(c.reached).toEqual([{ score: 0.5, ts: DAY, price: 200 }, { score: 0.6, ts: 4 * DAY, price: 300 }]);
    // 4.5% sold at 200 and 13.5% at 300, the rest worth 100.
    expect(c.vsHoldPct).toBeCloseTo(4.5 + 27);
    expect(now).toMatchObject({ end: null, reached: [], vsHoldPct: null });
  });
  it("has a ladder that sells everything it may, and names every score", () => {
    expect(LADDER.reduce((t, l) => t + l.sharePct, 0)).toBe(100);
    expect([0, 0.19, 0.2, 0.6, 0.8, 1].map(riskName)).toEqual(["Very low", "Very low", "Low", "High", "Extreme", "Extreme"]);
  });
  it("gives no score while an input is missing, and doesn't rewrite the past", () => {
    const days: RiskInput[] = Array.from({ length: 1000 }, (_, i) => {
      const wave = 2 + Math.sin(i / 60) + i / 1000;
      return { ts: Date.UTC(2015, 0, 1) + i * DAY, price: wave * 1000, mvrv: wave, mvrvZ: wave, supplyInProfit: wave, puell: wave, ma200w: 1000, fearGreed: NaN };
    });
    const all = scores(days);
    // 200 days for the average, then 180 to rank it.
    expect(all).toHaveLength(1000 - 199 - 179);
    expect(all.every((p) => p.score >= 0 && p.score <= 1)).toBe(true);
    expect(scores(days.slice(0, 700))).toEqual(all.slice(0, 700 - 378));
    expect(scores(days.map((d) => ({ ...d, puell: NaN })))).toEqual([]);
    expect(buildRisk(days).levels).toHaveLength(LADDER.length);
  });
});
