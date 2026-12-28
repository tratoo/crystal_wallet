import { dueAlerts, conditions, type AlertState, type NewAlert } from "../alerts";
import { buildPortfolio, type Prices } from "../portfolio";
import type { ChainId, Dashboard, Portfolio, Section, Wallet } from "../types";
import {
  addAlert,
  firstSnapshots,
  getKv,
  getPlan,
  listAlerts,
  listTokens,
  listWallets,
  loadSections,
  pendingAlerts,
  saveSection,
  saveSnapshot,
  setDelivery,
  setKv,
} from "./db";
import { evmReads } from "./evm";
import { push } from "./notify";
import { fetchPrices, type PriceInfo } from "./prices";
import { solanaReads } from "./solana";

const CHECK_EVERY = 5 * 60_000;
/** Consecutive failed checks before saying so: half an hour. */
const FAILURES_BEFORE_ALERT = 6;
const GIVE_UP_DELIVERY = 24 * 3_600_000;

const shared = globalThis as unknown as {
  crystalCheck?: Promise<void> | null;
  crystalTimer?: ReturnType<typeof setInterval>;
};

function readsFor(wallet: Wallet) {
  const tokens = listTokens();
  if (wallet.kind === "solana") {
    return solanaReads(
      wallet.address,
      new Map(tokens.filter((t) => t.chain === "solana").map((t) => [t.address, t.symbol])),
    );
  }
  const custom: Partial<Record<ChainId, string[]>> = {};
  for (const t of tokens) (custom[t.chain] ??= []).push(t.address);
  return evmReads(wallet.address, custom);
}

const storedData = (wallets: Wallet[]) =>
  wallets.map((wallet) => ({ wallet, sections: loadSections(wallet.id).map((s) => s.section) }));

const allLegs = (sections: Section[]) =>
  sections.flatMap((s) => s.positions).flatMap((p) => [...p.legs, ...(p.fees ?? [])]);

/** Give unverified tokens the name the price service knows them by. */
function nameTokens(data: { sections: Section[] }[], symbols: Record<string, string>) {
  for (const leg of data.flatMap((d) => allLegs(d.sections))) {
    if (leg.unverified && symbols[leg.priceId]) leg.symbol = symbols[leg.priceId].toUpperCase();
  }
}

function currentPortfolio(wallets: Wallet[]): Portfolio | null {
  const info = getKv<PriceInfo | null>("prices", null);
  const data = storedData(wallets);
  if (!info || !data.some((d) => d.sections.length)) return null;
  nameTokens(data, info.symbols);
  return buildPortfolio(data, info.prices as Prices);
}

async function runCheck() {
  const wallets = listWallets();
  if (!wallets.length) {
    setKv("problems", []);
    return;
  }
  const now = Date.now();
  const problems: string[] = [];

  for (const wallet of wallets) {
    await Promise.all(
      Object.entries(readsFor(wallet)).map(async ([name, read]) => {
        try {
          saveSection(wallet.id, name, now, await read());
        } catch (error) {
          console.error(`[crystal] ${wallet.label}: ${name}:`, error instanceof Error ? error.message : error);
          problems.push(`${wallet.label}: ${name}`);
        }
      }),
    );
  }
  try {
    const legs = storedData(wallets).flatMap((d) => allLegs(d.sections));
    setKv("prices", await fetchPrices(legs.map((l) => l.priceId)));
  } catch (error) {
    console.error("[crystal] Prices:", error instanceof Error ? error.message : error);
    problems.push("Prices");
  }

  // Wallets may have been removed meanwhile.
  const portfolio = currentPortfolio(listWallets());
  if (portfolio) problems.push(...portfolio.unpriced.map((s) => `No price for ${s}`));
  setKv("problems", problems);

  // A missing loan or balance would look like a real move. Nothing is recorded
  // and no trade is suggested unless every read worked.
  if (!portfolio || problems.length) {
    const failures = getKv("failures", 0) + 1;
    setKv("failures", failures);
    if (failures === FAILURES_BEFORE_ALERT) {
      record([
        {
          kind: "monitor",
          title: "Crystal can't check your wallets",
          message: `Rebalance and loan alerts are on hold until this works again: ${problems.slice(0, 3).join("; ")}.`,
        },
      ]);
    }
  } else {
    setKv("failures", 0);
    setKv("updatedAt", now);
    saveSnapshot(now, portfolio.perWallet);
    evaluate(portfolio);
  }
  await deliver();
}

function evaluate(portfolio: Portfolio) {
  const { alerts, state } = dueAlerts(
    conditions(portfolio, getPlan()),
    getKv<AlertState>("alertState", {}),
    Date.now(),
  );
  record(alerts);
  setKv("alertState", state);
}

function record(alerts: NewAlert[]) {
  const delivery = getPlan().ntfyTopic ? "pending" : "none";
  for (const a of alerts) addAlert({ ...a, ts: Date.now(), delivery });
}

/** Failed pushes stay pending and go out with the next check. */
async function deliver() {
  const { ntfyTopic } = getPlan();
  for (const alert of pendingAlerts()) {
    try {
      if (!ntfyTopic) throw new Error("no topic");
      await push(ntfyTopic, alert);
      setDelivery(alert.id, "sent");
    } catch {
      if (!ntfyTopic || Date.now() - alert.ts > GIVE_UP_DELIVERY) setDelivery(alert.id, "failed");
    }
  }
}

function start(): Promise<void> {
  const check = runCheck().finally(() => {
    if (shared.crystalCheck === check) shared.crystalCheck = null;
  });
  shared.crystalCheck = check;
  return check;
}

/** Joins a check already under way. */
export const refresh = () => shared.crystalCheck ?? start();

/** For after wallets or tokens change, when a check already under way would miss them. */
export async function refreshAfterChange() {
  while (shared.crystalCheck) await shared.crystalCheck.catch(() => {});
  await start();
}

/** Apply a changed plan to the figures already on hand. */
export async function planChanged() {
  if (shared.crystalCheck || getKv<string[]>("problems", []).length) return;
  const portfolio = currentPortfolio(listWallets());
  if (portfolio) evaluate(portfolio);
  await deliver();
}

export function startMonitor() {
  clearInterval(shared.crystalTimer);
  const tick = () => refresh().catch((e) => console.error("[crystal] Check failed:", e));
  shared.crystalTimer = setInterval(tick, CHECK_EVERY);
  void tick();
}

export function dashboard(): Dashboard {
  const wallets = listWallets();
  const portfolio = currentPortfolio(wallets);
  const updatedAt = getKv<number | null>("updatedAt", null);
  return {
    wallets,
    tokens: listTokens(),
    plan: getPlan(),
    portfolio,
    updatedAt,
    checking: !!shared.crystalCheck,
    problems: getKv<string[]>("problems", []),
    change30d: portfolio && change(30, portfolio.perWallet),
    alerts: listAlerts(),
  };
}

function change(days: number, perWallet: Record<number, number>): Dashboard["change30d"] {
  const now = Date.now();
  const first = firstSnapshots(now - days * 86_400_000);
  const since = Math.min(...first.map((f) => f.ts));
  if (!first.length || now - since < 86_400_000) return null;
  return { usd: first.reduce((t, f) => t + (perWallet[f.wallet_id] ?? 0) - f.net_worth, 0), since };
}

export const portfolioForHistory = () => currentPortfolio(listWallets());
