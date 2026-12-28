import type { HistoryPoint } from "../types";
import { SPOT_IDS, type Prices } from "../portfolio";

const BASE = "https://coins.llama.fi";
/** Below this DefiLlama is guessing from a thin pool, which is how spam tokens get "worth" millions. */
const MIN_CONFIDENCE = 0.8;

export interface PriceInfo {
  prices: Prices;
  symbols: Record<string, string>;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Price service answered ${res.status}`);
  return res.json() as Promise<T>;
}

export async function fetchPrices(ids: Iterable<string>): Promise<PriceInfo> {
  const list = [...new Set([...ids, ...Object.values(SPOT_IDS)])];
  const out: PriceInfo = { prices: {}, symbols: {} };
  for (let i = 0; i < list.length; i += 60) {
    const { coins } = await getJson<{
      coins: Record<string, { price: number; symbol?: string; confidence?: number }>;
    }>(`${BASE}/prices/current/${list.slice(i, i + 60).join(",")}`);
    for (const [id, c] of Object.entries(coins)) {
      if ((c.confidence ?? 1) < MIN_CONFIDENCE) continue;
      out.prices[id] = c.price;
      if (c.symbol) out.symbols[id] = c.symbol;
    }
  }
  if (!out.prices[SPOT_IDS.BTC!]) throw new Error("No bitcoin price available");
  return out;
}

const RANGES = {
  "7d": { days: 7, span: 43, period: "4h" },
  "1m": { days: 30, span: 31, period: "1d" },
  "3m": { days: 90, span: 91, period: "1d" },
  "1y": { days: 365, span: 366, period: "1d" },
} as const;
export type Range = keyof typeof RANGES;

const MAX_SERIES = 500;
const cache = new Map<string, { at: number; series: [number, number][] }>();

async function priceSeries(id: string, range: Range): Promise<[number, number][]> {
  const key = `${id}|${range}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.series;
  const { days, span, period } = RANGES[range];
  const start = Math.floor(Date.now() / 1000) - days * 86_400;
  const { coins } = await getJson<{ coins: Record<string, { prices: { timestamp: number; price: number }[] }> }>(
    `${BASE}/chart/${id}?start=${start}&span=${span}&period=${period}`,
  );
  const series = (coins[id]?.prices ?? []).map((p): [number, number] => [p.timestamp * 1000, p.price]);
  if (cache.size >= MAX_SERIES) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), series });
  return series;
}

export interface PastHoldings {
  netWorth: number;
  holdings: { priceId: string; amount: number; usd: number }[];
}

/**
 * What today's exact holdings (debts included) would have been worth before.
 * Not a record of the past: trades, deposits and pool rebalancing are ignored,
 * and assets under 1% of the portfolio are held at today's price.
 */
export async function pastPrices(p: PastHoldings, range: Range): Promise<HistoryPoint[]> {
  const gross = p.holdings.reduce((t, h) => t + Math.abs(h.usd), 0);
  const main = p.holdings.filter((h) => Math.abs(h.usd) > gross * 0.01).slice(0, 15);
  if (!main.length) return [];
  const btc = await priceSeries(SPOT_IDS.BTC!, range);
  const series = await Promise.all(main.map((h) => priceSeries(h.priceId, range)));
  const rest = p.netWorth - main.reduce((t, h) => t + h.usd, 0);
  const points = btc.slice(0, -1).map(([ts]) => ({
    ts,
    value:
      rest +
      main.reduce((total, h, i) => {
        const at = nearest(series[i], ts);
        return total + (at === null ? h.usd : h.amount * at);
      }, 0),
  }));
  return [...points, { ts: Date.now(), value: p.netWorth }];
}

function nearest(series: [number, number][], ts: number): number | null {
  let best: [number, number] | null = null;
  for (const s of series) if (!best || Math.abs(s[0] - ts) < Math.abs(best[0] - ts)) best = s;
  return best && Math.abs(best[0] - ts) < 3 * 86_400_000 ? best[1] : null;
}
