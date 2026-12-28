import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/api";
import { conditions, dueAlerts, type NewAlert } from "../alerts";
import type { Plan, Portfolio, Reading } from "../types";
import { addAlerts, load, readingKey, recordWorth, update, type Saved } from "./store";

const CHECK_EVERY = 5 * 60_000;

function notify(alerts: NewAlert[]) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  for (const a of alerts) {
    try {
      new Notification(a.title, { body: a.message });
    } catch {
      // Phones only allow notifications from installed apps.
    }
  }
}

function evaluate(s: Saved, portfolio: Portfolio, plan: Plan, now: number) {
  const { alerts, state } = dueAlerts(conditions(portfolio, plan), s.alertState, now);
  return { alerts, changes: { ...addAlerts(s, alerts, now), alertState: state } };
}

export function savePlan(plan: Plan) {
  let due: NewAlert[] = [];
  update((s) => {
    if (s.last?.of !== readingKey(s)) return { plan };
    const { alerts, changes } = evaluate(s, s.last.portfolio, plan, Date.now());
    due = alerts;
    return { plan, ...changes };
  });
  notify(due);
}

function accept(of: string, { portfolio, problems }: Reading) {
  // A missing loan or balance would look like a real move, so only a complete
  // reading is recorded or judged.
  if (!portfolio || problems.length) return;
  let due: NewAlert[] = [];
  update((s) => {
    if (readingKey(s) !== of) return {};
    const now = Date.now();
    const { alerts, changes } = evaluate(s, portfolio, s.plan, now);
    due = alerts;
    return { ...changes, last: { of, at: now, portfolio }, history: recordWorth(s, portfolio.perWallet, now) };
  });
  notify(due);
}

/** Runs in one tab at a time, so two open tabs don't record or alert twice. */
async function inOneTab(work: () => Promise<void>, wait: boolean) {
  if (!navigator.locks) return work();
  await navigator.locks.request("crystal-check", wait ? {} : { ifAvailable: true }, async (lock) => {
    if (lock) await work();
  });
}

export function useChecks(key: string | null) {
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<{ of: string; value: Reading } | null>(null);
  const run = useRef(0);

  const check = useCallback(async (wait = true) => {
    const { wallets, tokens } = load();
    if (!wallets.length) return;
    const of = readingKey(load());
    const mine = ++run.current;
    setChecking(true);
    try {
      await inOneTab(async () => {
        const value = await api<Reading>("portfolio", {
          wallets: wallets.map(({ id, address, kind }) => ({ id, address, kind })),
          tokens,
        });
        accept(of, value);
        if (run.current === mine) {
          setReading({ of, value });
          setError(null);
        }
      }, wait);
    } catch (e) {
      if (run.current === mine) setError((e as Error).message);
    }
    if (run.current === mine) setChecking(false);
  }, []);

  useEffect(() => {
    if (key === null) return;
    const first = setTimeout(check, 0);
    const timer = setInterval(() => check(false), CHECK_EVERY);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [key, check]);

  return { checking, error, check, reading: reading?.of === key ? reading.value : null };
}
