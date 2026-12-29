import { useSyncExternalStore } from "react";
import { z } from "zod";
import type { AlertState } from "../alerts";
import { thin, type Snapshot } from "../history";
import { btcCostSchema, MAX_TOKENS, MAX_WALLETS, planSchema, tokenSchema, walletRefSchema } from "../schema";
import type { Alert, CustomToken, Plan, Portfolio, Wallet } from "../types";

/** Everything Crystal Wallet knows, kept in this browser only. */
export interface Saved {
  wallets: Wallet[];
  tokens: CustomToken[];
  plan: Plan;
  /** Average dollars paid per bitcoin, as entered by the user. */
  btcCost: number | null;
  alerts: Alert[];
  alertState: AlertState;
  history: Snapshot[];
  nextId: number;
  /** The last complete reading, and which wallets and tokens it was for. */
  last: { of: string; at: number; portfolio: Portfolio } | null;
  /** Set while phone alerts are on. The key is what lets this browser change or stop them. */
  phone: { key: string; topic: string; synced: string | null } | null;
}

const KEY = "crystal";
const MAX_ALERTS = 30;

const EMPTY: Saved = {
  wallets: [],
  tokens: [],
  plan: { active: false, targetPct: 50, bandPct: 5, minTradeUsd: 100, minHealth: 1.5 },
  btcCost: null,
  alerts: [],
  alertState: {},
  history: [],
  nextId: 1,
  last: null,
  phone: null,
};

const backupSchema = z.object({
  wallets: z.array(walletRefSchema.and(z.object({ label: z.string().max(60) }))).max(MAX_WALLETS),
  tokens: z.array(tokenSchema).max(MAX_TOKENS),
  plan: planSchema,
  btcCost: btcCostSchema.nullable().default(null),
  history: z.array(z.object({ ts: z.number(), worth: z.record(z.string(), z.number()) })),
  phone: z
    .object({ key: z.string().regex(/^[0-9a-f]{64}$/), topic: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/) })
    .nullable()
    .default(null),
});

let cache: { raw: string | null; value: Saved } | null = null;
const listeners = new Set<() => void>();

export function load(): Saved {
  const raw = localStorage.getItem(KEY);
  if (cache?.raw === raw) return cache.value;
  let value = EMPTY;
  try {
    if (raw) value = { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    // Unreadable data is as good as none.
  }
  cache = { raw, value };
  return value;
}

/** Works from what's stored now, so a change made in another tab isn't lost. */
export function update(change: (saved: Saved) => Partial<Saved>) {
  const now = load();
  const value = { ...now, ...change(now) };
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    throw new Error("This browser wouldn't save the change. Its storage may be full or turned off.");
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Null while the page is still static HTML from the server. */
export const useSaved = (): Saved | null => useSyncExternalStore(subscribe, load, () => null);

export const readingKey = (s: Pick<Saved, "wallets" | "tokens">) =>
  JSON.stringify([s.wallets.map((w) => w.address), s.tokens.map((t) => [t.chain, t.address])]);

export function addWallet(wallet: Omit<Wallet, "id">) {
  update((s) => {
    if (s.wallets.some((w) => w.address === wallet.address)) throw new Error("You're already tracking that wallet.");
    if (s.wallets.length >= MAX_WALLETS) throw new Error(`You can track up to ${MAX_WALLETS} wallets.`);
    return { wallets: [...s.wallets, { ...wallet, id: s.nextId }], nextId: s.nextId + 1 };
  });
}

export function removeWallet(id: number) {
  update((s) => ({
    wallets: s.wallets.filter((w) => w.id !== id),
    history: s.history.flatMap(({ ts, worth }) => {
      const rest = Object.fromEntries(Object.entries(worth).filter(([k]) => k !== String(id)));
      return Object.keys(rest).length ? [{ ts, worth: rest }] : [];
    }),
  }));
}

export function addToken(token: CustomToken) {
  update((s) => {
    if (s.tokens.some((t) => t.chain === token.chain && t.address === token.address)) {
      throw new Error("That token is already tracked.");
    }
    if (s.tokens.length >= MAX_TOKENS) throw new Error(`You can add up to ${MAX_TOKENS} tokens.`);
    return { tokens: [...s.tokens, token] };
  });
}

export const removeToken = (token: CustomToken) =>
  update((s) => ({ tokens: s.tokens.filter((t) => t.chain !== token.chain || t.address !== token.address) }));

export function addAlerts(s: Saved, alerts: Omit<Alert, "id" | "ts">[], now: number): Pick<Saved, "alerts" | "nextId"> {
  const added = alerts.map((a, i) => ({ ...a, id: s.nextId + i, ts: now }));
  return { alerts: [...added.reverse(), ...s.alerts].slice(0, MAX_ALERTS), nextId: s.nextId + alerts.length };
}

export const saveBtcCost = (btcCost: number | null) => update(() => ({ btcCost }));

export const recordWorth = (s: Saved, worth: Record<number, number>, now: number) =>
  thin([...s.history, { ts: now, worth }], now);

export function backup(): string {
  const { wallets, tokens, plan, btcCost, history, phone } = load();
  return JSON.stringify({ wallets, tokens, plan, btcCost, history, phone: phone && { key: phone.key, topic: phone.topic } });
}

export function restore(text: string) {
  let parsed;
  try {
    parsed = backupSchema.safeParse(JSON.parse(text));
  } catch {
    throw new Error("That file isn't a Crystal Wallet backup.");
  }
  if (!parsed.success) throw new Error("That file isn't a Crystal Wallet backup.");
  const data = parsed.data;
  update((s) => ({
    ...EMPTY,
    ...data,
    // Dropping this browser's own key would leave its alerts running with no way to stop them.
    phone: data.phone ? { ...data.phone, synced: null } : s.phone,
    nextId: Math.max(0, ...data.wallets.map((w) => w.id)) + 1,
  }));
}
