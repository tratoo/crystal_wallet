/**
 * Bitcoin risk score from 0 to 1, and the sell levels built on it. The formula,
 * weights and ladder follow the Bitcoin On-Chain Crystal Ball dashboard, so the
 * two apps agree.
 */

/** Share of the bitcoin you're willing to sell, at each score. Adds up to 100. */
export const LADDER = [
  { score: 0.5, sharePct: 5 },
  { score: 0.6, sharePct: 15 },
  { score: 0.7, sharePct: 20 },
  { score: 0.8, sharePct: 25 },
  { score: 0.9, sharePct: 20 },
  { score: 0.95, sharePct: 15 },
] as const;
/** Never sold by the ladder. */
export const KEEP_PCT = 10;
/** A cycle ends, and every level can be sold at again, once the score is back below this. */
const RESET = 0.2;

const WEIGHTS = { mvrvZ: 25, mvrv: 15, supplyInProfit: 20, puell: 15, mayer: 10, vs200w: 15 };
const MIN_HISTORY = 180;
const DAY = 86_400_000;
const GENESIS = Date.UTC(2009, 0, 3);

/** One day of inputs. NaN where a source has no value yet. */
export interface RiskInput {
  ts: number;
  price: number;
  mvrv: number;
  mvrvZ: number;
  supplyInProfit: number;
  puell: number;
  ma200w: number;
  fearGreed: number;
}

export interface RiskPoint {
  ts: number;
  price: number;
  score: number;
}

export interface Reached {
  score: number;
  ts: number;
  price: number;
}

export interface Cycle {
  start: number;
  /** Null while it's still running. */
  end: number | null;
  peak: number;
  reached: Reached[];
  /** Selling at the levels compared with holding to the end, in percent. Null while running. */
  vsHoldPct: number | null;
}

export interface SellLevel {
  score: number;
  sharePct: number;
  /** Rough price from past cycles: middle, and the middle half of cases. Null with under two cases. */
  price: { mid: number; low: number; high: number; cases: number } | null;
  /** When this running cycle got there, or null. */
  reached: Reached | null;
  /** The last time any cycle got there. */
  last: Reached | null;
}

export interface Risk {
  points: RiskPoint[];
  levels: SellLevel[];
  cycles: Cycle[];
}

export function riskName(score: number): string {
  return ["Very low", "Low", "Moderate", "High", "Extreme"][Math.min(4, Math.floor(score * 5 + 1e-9))];
}

/** Where each value ranks (0 to 1) among itself and everything before it. Never looks ahead. */
export function runningRank(values: number[]): number[] {
  const sorted = [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b);
  const index = new Map(sorted.map((v, i) => [v, i + 1]));
  const tree = new Uint32Array(sorted.length + 1);
  const upTo = (i: number) => {
    let n = 0;
    for (; i > 0; i -= i & -i) n += tree[i];
    return n;
  };
  let count = 0;
  return values.map((v) => {
    if (!Number.isFinite(v)) return NaN;
    const i = index.get(v)!;
    for (let j = i; j < tree.length; j += j & -j) tree[j]++;
    count++;
    const below = upTo(i - 1);
    const ties = upTo(i) - below;
    return count < MIN_HISTORY ? NaN : (below + (ties + 1) / 2) / count;
  });
}

/** Price over its long-term trend, each day's trend fitted only on the days before it. */
function overTrend(days: RiskInput[]): number[] {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  return days.map(({ ts, price }) => {
    if (!(price > 0)) return NaN;
    const x = Math.log(Math.max((ts - GENESIS) / DAY, 1));
    const y = Math.log(price);
    const d = n * sxx - sx * sx;
    let ratio = NaN;
    if (n >= 365 && d > 1e-12) {
      const slope = (n * sxy - sx * sy) / d;
      ratio = price / Math.exp((sy - slope * sx) / n + slope * x);
    }
    n++;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
    return ratio;
  });
}

function average(values: number[], days: number): number[] {
  let sum = 0;
  let first = values.findIndex(Number.isFinite);
  if (first < 0) first = values.length;
  return values.map((v, i) => {
    if (i < first) return NaN;
    sum += v;
    if (i - days >= first) sum -= values[i - days];
    return i - first + 1 >= days ? sum / days : NaN;
  });
}

/** Days must be in order and without gaps in `price` once it starts. */
export function scores(days: RiskInput[]): RiskPoint[] {
  const ma200d = average(days.map((d) => d.price), 200);
  const rank = {
    mvrvZ: runningRank(days.map((d) => d.mvrvZ)),
    mvrv: runningRank(days.map((d) => d.mvrv)),
    supplyInProfit: runningRank(days.map((d) => d.supplyInProfit)),
    puell: runningRank(days.map((d) => d.puell)),
    mayer: runningRank(days.map((d, i) => d.price / ma200d[i])),
    vs200w: runningRank(days.map((d) => d.price / d.ma200w)),
  };
  const feeling = runningRank(days.map((d) => d.fearGreed));
  const trend = runningRank(overTrend(days));
  const parts = Object.entries(WEIGHTS) as [keyof typeof WEIGHTS, number][];
  const total = parts.reduce((t, [, w]) => t + w, 0);
  const blend = (score: number, extra: number) => (Number.isFinite(extra) ? score * 0.85 + extra * 0.15 : score);

  return days.flatMap(({ ts, price }, i) => {
    const base = parts.reduce((t, [key, w]) => t + rank[key][i] * w, 0) / total;
    return Number.isFinite(base) ? [{ ts, price, score: blend(blend(base, feeling[i]), trend[i]) }] : [];
  });
}

/** Splits history where the score falls back below the reset, and replays the ladder in each part. */
export function cycles(points: RiskPoint[]): Cycle[] {
  const out: Cycle[] = [];
  let run: RiskPoint[] = [];
  const close = (end: RiskPoint | null) => {
    if (!run.length) return;
    const reached = LADDER.flatMap(({ score }): Reached[] => {
      const i = run.findIndex((p, j) => j > 0 && run[j - 1].score < score && p.score >= score);
      return i < 0 ? [] : [{ score, ts: run[i].ts, price: run[i].price }];
    });
    let vsHoldPct: number | null = null;
    if (end) {
      let left = 1;
      let cash = 0;
      for (const r of reached) {
        const sold = ((100 - KEEP_PCT) / 100) * (LADDER.find((l) => l.score === r.score)!.sharePct / 100);
        left -= sold;
        cash += sold * r.price;
      }
      vsHoldPct = ((cash + left * end.price) / end.price - 1) * 100;
    }
    out.push({ start: run[0].ts, end: end?.ts ?? null, peak: Math.max(...run.map((p) => p.score)), reached, vsHoldPct });
    run = [];
  };
  points.forEach((p, i) => {
    if (p.score >= RESET) {
      // The day before belongs too, so a jump from below still counts as reaching a level.
      if (!run.length && i > 0) run.push(points[i - 1]);
      run.push(p);
    } else close(p);
  });
  close(null);
  return out;
}

function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const i = Math.floor(at);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (at - i);
}

/**
 * Turns a score into a rough price: how far above its one-year low bitcoin was
 * when it reached that score before, applied to today's one-year low.
 */
function likelyPrice(points: RiskPoint[], score: number): SellLevel["price"] {
  const yearLow = (i: number) => {
    let low = Infinity;
    let n = 0;
    for (let j = i; j >= 0 && points[i].ts - points[j].ts <= 365 * DAY; j--, n++) low = Math.min(low, points[j].price);
    return n >= 90 ? low : null;
  };
  const ratios: number[] = [];
  let last = -Infinity;
  for (let i = 1; i < points.length; i++) {
    if (points[i - 1].score >= score || points[i].score < score) continue;
    // Crossings close together are the same event.
    if (points[i].ts - last < 180 * DAY) continue;
    const low = yearLow(i);
    if (low === null) continue;
    ratios.push(points[i].price / low);
    last = points[i].ts;
  }
  const low = yearLow(points.length - 1);
  if (ratios.length < 2 || low === null) return null;
  ratios.sort((a, b) => a - b);
  const [q25, q50, q75] = [0.25, 0.5, 0.75].map((q) => low * quantile(ratios, q));
  return { mid: q50, low: q25, high: q75, cases: ratios.length };
}

export function buildRisk(days: RiskInput[]): Risk {
  const points = scores(days);
  const all = cycles(points);
  const running = all.at(-1)?.end === null ? all.at(-1)! : null;
  const at = (c: Cycle | null, score: number) => c?.reached.find((r) => r.score === score) ?? null;
  return {
    points,
    cycles: all.filter((c) => c.reached.length > 0),
    levels: LADDER.map(({ score, sharePct }) => ({
      score,
      sharePct,
      price: likelyPrice(points, score),
      reached: at(running, score),
      last: all.reduce<Reached | null>((found, c) => at(c, score) ?? found, null),
    })),
  };
}
