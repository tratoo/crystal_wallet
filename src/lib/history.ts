import type { HistoryPoint } from "./types";

/** Net worth per wallet id at one moment. */
export interface Snapshot {
  ts: number;
  worth: Record<string, number>;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Every reading for a week, hourly for three months, then daily for two years. */
export function thin(history: Snapshot[], now: number): Snapshot[] {
  const seen = new Set<string>();
  return history
    .toReversed()
    .filter((s) => {
      const age = now - s.ts;
      if (age < 7 * DAY) return true;
      if (age > 730 * DAY) return false;
      const step = age < 90 * DAY ? HOUR : DAY;
      const bucket = `${step}:${Math.floor(s.ts / step)}`;
      if (seen.has(bucket)) return false;
      seen.add(bucket);
      return true;
    })
    .reverse();
}

export const totals = (history: Snapshot[], since: number): HistoryPoint[] =>
  history
    .filter((s) => s.ts >= since)
    .map((s) => ({ ts: s.ts, value: Object.values(s.worth).reduce((a, b) => a + b, 0) }));

export interface Change {
  usd: number;
  since: number;
}

/** Counts each wallet from its first reading in the window, so adding one isn't a gain. */
export function change(history: Snapshot[], perWallet: Record<number, number>, days: number, now: number): Change | null {
  const recent = history.filter((s) => s.ts >= now - days * DAY);
  if (!recent.length || now - recent[0].ts < DAY) return null;
  let usd = 0;
  for (const [id, worth] of Object.entries(perWallet)) {
    const first = recent.find((s) => id in s.worth);
    if (first) usd += worth - first.worth[id];
  }
  return { usd, since: recent[0].ts };
}
