import { z } from "zod";
import { buildRisk, type Risk, type RiskInput } from "../risk";

const DAY = 86_400_000;
const FRESH_MS = 6 * 3_600_000;
const RETRY_MS = 5 * 60_000;
/** Prices before this are left out, to score the same days as the Crystal Ball dashboard. */
const FIRST_PRICE = Date.UTC(2014, 8, 17);

const rows = z.object({ data: z.array(z.looseObject({ date: z.iso.date() })).min(1) });
const moods = z.object({ data: z.array(z.object({ value: z.coerce.number(), timestamp: z.coerce.number() })).min(1) });

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

type Series = Map<number, number>;

async function metric(id: string, field: string): Promise<Series> {
  const { data } = rows.parse(await getJson(`https://data.explore21.com/v1/metrics/${id}?from=2010-01-01`));
  const out: Series = new Map();
  for (const row of data) {
    const value = row[field];
    if (typeof value === "number" && Number.isFinite(value)) out.set(Date.parse(row.date), value);
  }
  if (!out.size) throw new Error(`No ${field} in ${id}`);
  return out;
}

async function fearGreed(): Promise<Series> {
  const { data } = moods.parse(await getJson("https://api.alternative.me/fng/?limit=0&format=json"));
  return new Map(data.map((d) => [Math.floor((d.timestamp * 1000) / DAY) * DAY, d.value]));
}

async function load(): Promise<Risk> {
  // All or nothing: a score with an input missing would not be comparable with the levels.
  const [price, mvrv, mvrvZ, supplyInProfit, puell, ma200w, mood] = await Promise.all([
    metric("bitcoin-price", "btc_close_usd"),
    metric("bitcoin-mvrv-ratio", "mvrv_ratio"),
    metric("bitcoin-mvrv-z-score", "mvrv_z_score"),
    metric("bitcoin-percent-supply-in-profit", "percent_supply_in_profit"),
    metric("bitcoin-puell-multiple", "puell_multiple"),
    metric("bitcoin-200-week-moving-average", "ma_200w_usd"),
    fearGreed(),
  ]);
  const start = Math.min(...[mvrv, mvrvZ, supplyInProfit, puell].map((s) => Math.min(...s.keys())));
  const end = Math.max(...price.keys());
  const last: Omit<RiskInput, "ts"> = {
    price: NaN, mvrv: NaN, mvrvZ: NaN, supplyInProfit: NaN, puell: NaN, ma200w: NaN, fearGreed: NaN,
  };
  const days: RiskInput[] = [];
  for (let ts = start; ts <= end; ts += DAY) {
    if (ts >= FIRST_PRICE) last.price = price.get(ts) ?? last.price;
    last.mvrv = mvrv.get(ts) ?? last.mvrv;
    last.mvrvZ = mvrvZ.get(ts) ?? last.mvrvZ;
    last.supplyInProfit = supplyInProfit.get(ts) ?? last.supplyInProfit;
    last.puell = puell.get(ts) ?? last.puell;
    last.ma200w = ma200w.get(ts) ?? last.ma200w;
    last.fearGreed = mood.get(ts) ?? last.fearGreed;
    days.push({ ts, ...last });
  }
  const risk = buildRisk(days);
  if (!risk.points.length) throw new Error("Not enough history for a score");
  return {
    ...risk,
    points: risk.points.map((p) => ({ ts: p.ts, price: Math.round(p.price), score: Number(p.score.toFixed(3)) })),
  };
}

let good: { at: number; risk: Risk } | null = null;
let failedAt = 0;
let loading: Promise<Risk> | null = null;

/** Shared by all visitors. Keeps the last good answer when a source is down; the page shows its date. */
export async function readRisk(): Promise<Risk> {
  const now = Date.now();
  if (good && now - good.at < FRESH_MS) return good.risk;
  if (now - failedAt < RETRY_MS) {
    if (good) return good.risk;
    throw new Error("Failed a moment ago");
  }
  loading ??= load().finally(() => {
    loading = null;
  });
  try {
    const risk = await loading;
    good = { at: Date.now(), risk };
    return risk;
  } catch (e) {
    failedAt = Date.now();
    console.error("[crystal] Risk score:", e instanceof Error ? e.message : e);
    if (good) return good.risk;
    throw e;
  }
}
