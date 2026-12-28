import type { Alert, Plan, Portfolio } from "./types";
import { capitalize, fmtBtc, fmtPct, fmtUsd } from "./format";
import { rebalance } from "./rebalance";

export type AlertState = Record<string, { ts: number; active: boolean }>;
export type NewAlert = Pick<Alert, "kind" | "title" | "message">;

const HOUR = 3_600_000;
/** Remind about something still unresolved. */
const REMIND_AFTER = 24 * HOUR;
/** Hovering around a threshold shouldn't send a message on every crossing. */
const QUIET_AFTER = 6 * HOUR;
const CRITICAL_HEALTH = 1.1;
const DUST_USD = 10;

interface Condition extends NewAlert {
  key: string;
}

export function conditions(p: Portfolio, plan: Plan): Condition[] {
  const out: Condition[] = [];
  const r = plan.active ? rebalance(p, plan) : null;
  if (r && r.action !== "hold") {
    const verb = r.action === "buy" ? "Buy" : "Sell";
    out.push({
      key: `rebalance:${r.action}`,
      kind: "rebalance",
      title: `${verb} ${fmtBtc(Math.abs(r.tradeBtc))} BTC`,
      message: `Bitcoin is ${fmtPct(r.weightPct)} of net worth; your target is ${fmtPct(plan.targetPct)}. ${
        r.action === "buy" ? "Buying" : "Selling"
      } ${fmtUsd(Math.abs(r.tradeUsd))} at ${fmtUsd(p.btcPrice!)} brings it back.`,
    });
  }
  for (const loan of p.loans) {
    if (loan.health === null || loan.debtUsd < DUST_USD) continue;
    const critical = loan.health < CRITICAL_HEALTH;
    if (!critical && loan.health >= plan.minHealth) continue;
    out.push({
      key: `${critical ? "critical" : "health"}:${loan.id}`,
      kind: "health",
      title: critical ? `${loan.protocol} loan close to liquidation` : `${loan.protocol} loan needs attention`,
      message: `Health is ${loan.health.toFixed(2)} on ${capitalize(loan.chain)}; liquidation starts at 1. Repay part of the ${fmtUsd(
        loan.debtUsd,
      )} debt or add collateral.`,
    });
  }
  for (const pos of p.positions) {
    if (!pos.range || pos.range.inRange || pos.usd < DUST_USD) continue;
    const pair = pos.legs.map((l) => l.symbol).join("/");
    out.push({
      key: `range:${pos.id}`,
      kind: "range",
      title: `${pair} pool out of range`,
      message: `Your ${fmtUsd(pos.usd)} ${pos.protocol} position on ${capitalize(pos.chain)} has stopped earning fees.`,
    });
  }
  return out;
}

export function dueAlerts(current: Condition[], previous: AlertState, now: number) {
  const state: AlertState = {};
  const due: Condition[] = [];
  const active = new Set(current.map((c) => c.key));
  for (const [key, s] of Object.entries(previous)) {
    if (!active.has(key) && now - s.ts < QUIET_AFTER) state[key] = { ts: s.ts, active: false };
  }
  for (const c of current) {
    const before = previous[c.key];
    const wait = !before ? 0 : !before.active ? QUIET_AFTER : c.kind === "range" ? Infinity : REMIND_AFTER;
    const isDue = !before || now - before.ts >= wait;
    if (isDue) due.push(c);
    state[c.key] = { ts: isDue ? now : before.ts, active: true };
  }

  const ranges = due.filter((c) => c.kind === "range");
  const alerts: NewAlert[] = due
    .filter((c) => c.kind !== "range" || ranges.length <= 3)
    .map(({ kind, title, message }) => ({ kind, title, message }));
  if (ranges.length > 3) {
    alerts.push({
      kind: "range",
      title: `${ranges.length} pools out of range`,
      message: "These liquidity positions have stopped earning fees. Open Crystal Wallet to see which.",
    });
  }
  return { alerts, state };
}
