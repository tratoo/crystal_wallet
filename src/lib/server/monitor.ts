import { conditions, dueAlerts, type NewAlert } from "../alerts";
import { push } from "./notify";
import { readWallets } from "./read";
import { alertsEnabled, deleteWatch, getWatch, listWatchIds, saveState, type WatchState } from "./watches";

const CHECK_EVERY = 5 * 60_000;
/** Consecutive failed checks before saying so: half an hour. */
const FAILURES_BEFORE_ALERT = 6;
const DAY = 86_400_000;
const GIVE_UP_DELIVERY = DAY;
/** Someone who hasn't opened Crystal Wallet for this long may have lost the browser that can turn alerts off. */
const FORGET_AFTER = 90 * DAY;

/** Applies one reading to a watch. Exported for tests. */
export function judge(
  state: WatchState,
  config: Parameters<typeof conditions>[1],
  { portfolio, problems }: Awaited<ReturnType<typeof readWallets>>,
  now: number,
): WatchState {
  const queue = (alerts: NewAlert[]) => [...state.pending, ...alerts.map((a) => ({ ...a, ts: now }))];
  if (!portfolio || problems.length) {
    const failures = state.failures + 1;
    const say = failures === FAILURES_BEFORE_ALERT;
    return {
      ...state,
      failures,
      pending: queue(
        say
          ? [
              {
                kind: "monitor",
                title: "Crystal Wallet can't check your wallets",
                message: "Other alerts are on hold until this works again. Open Crystal Wallet to see what's failing.",
              },
            ]
          : [],
      ),
    };
  }
  const { alerts, state: alertState } = dueAlerts(conditions(portfolio, config), state.alertState, now);
  return { alertState, failures: 0, pending: queue(alerts), lastOk: now };
}

async function check(id: string) {
  const before = getWatch(id);
  if (!before) return;
  if (Date.now() - before.seen > FORGET_AFTER) {
    await push(before.config.topic, {
      title: "Crystal Wallet alerts have ended",
      message: "You haven't opened Crystal Wallet for 90 days, so your wallets were removed from its server. Open it to start again.",
    }).catch(() => {});
    deleteWatch(id);
    return;
  }
  if (!before.config.wallets.length) return;
  const reading = await readWallets(before.config.wallets, before.config.tokens);

  // The owner may have changed something or turned alerts off during the read.
  const watch = getWatch(id);
  if (!watch || JSON.stringify(watch.config.wallets) !== JSON.stringify(before.config.wallets)) return;
  let state = judge(watch.state, watch.config.plan, reading, Date.now());
  saveState(id, state);

  const undelivered: WatchState["pending"] = [];
  for (const alert of state.pending) {
    try {
      await push(watch.config.topic, alert);
    } catch {
      if (Date.now() - alert.ts < GIVE_UP_DELIVERY) undelivered.push(alert);
    }
  }
  state = { ...state, pending: undelivered };
  saveState(id, state);
}

const shared = globalThis as unknown as {
  crystalQueue?: Promise<void>;
  crystalTimer?: ReturnType<typeof setInterval>;
  crystalRound?: boolean;
};

/** One at a time, so a watch is never judged twice at once. */
export function checkWatch(id: string): Promise<void> {
  shared.crystalQueue = (shared.crystalQueue ?? Promise.resolve())
    .then(() => check(id))
    .catch((e) => console.error("[crystal] Check failed:", e instanceof Error ? e.message : e));
  return shared.crystalQueue;
}

async function round() {
  if (shared.crystalRound) return;
  shared.crystalRound = true;
  try {
    for (const id of listWatchIds()) await checkWatch(id);
  } finally {
    shared.crystalRound = false;
  }
}

export function startMonitor() {
  if (!alertsEnabled()) return;
  clearInterval(shared.crystalTimer);
  const tick = () => round().catch((e) => console.error("[crystal] Checks failed:", e));
  shared.crystalTimer = setInterval(tick, CHECK_EVERY);
  void tick();
}
