import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Alert, ChainId, CustomToken, Plan, Section, Wallet, WalletKind } from "../types";

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS wallets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL, address TEXT NOT NULL UNIQUE, kind TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chain TEXT NOT NULL, address TEXT NOT NULL, symbol TEXT NOT NULL,
    UNIQUE (chain, address)
  );
  CREATE TABLE IF NOT EXISTS sections (
    wallet_id INTEGER NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    name TEXT NOT NULL, ts INTEGER NOT NULL, payload TEXT NOT NULL,
    PRIMARY KEY (wallet_id, name)
  );
  CREATE TABLE IF NOT EXISTS snapshots (
    ts INTEGER NOT NULL,
    wallet_id INTEGER NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    net_worth REAL NOT NULL,
    PRIMARY KEY (ts, wallet_id)
  );
  CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
    message TEXT NOT NULL, delivery TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const store = globalThis as unknown as { crystalDb?: DatabaseSync };

function db(): DatabaseSync {
  if (!store.crystalDb) {
    const file = process.env.CRYSTAL_DB ?? path.join(process.cwd(), "data", "crystal.db");
    mkdirSync(path.dirname(file), { recursive: true });
    store.crystalDb = new DatabaseSync(file);
    store.crystalDb.exec(SCHEMA);
  }
  return store.crystalDb;
}

const all = <T>(sql: string, ...args: (string | number)[]) => db().prepare(sql).all(...args) as T[];
const run = (sql: string, ...args: (string | number)[]) => db().prepare(sql).run(...args);

export function getKv<T>(key: string, fallback: T): T {
  const row = all<{ value: string }>("SELECT value FROM kv WHERE key = ?", key)[0];
  return row ? (JSON.parse(row.value) as T) : fallback;
}
export function setKv(key: string, value: unknown) {
  run(
    "INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    JSON.stringify(value),
  );
}

export const listWallets = () =>
  all<Wallet>("SELECT id, label, address, kind FROM wallets ORDER BY id").map((w) => ({ ...w }));
export const addWallet = (label: string, address: string, kind: WalletKind) =>
  Number(run("INSERT INTO wallets (label, address, kind) VALUES (?, ?, ?)", label, address, kind).lastInsertRowid);
export const removeWallet = (id: number) => run("DELETE FROM wallets WHERE id = ?", id).changes > 0;

export const listTokens = () =>
  all<CustomToken>("SELECT id, chain, address, symbol FROM tokens ORDER BY id").map((t) => ({ ...t }));
export const addToken = (chain: ChainId, address: string, symbol: string) =>
  run("INSERT INTO tokens (chain, address, symbol) VALUES (?, ?, ?)", chain, address, symbol);
export const removeToken = (id: number) => run("DELETE FROM tokens WHERE id = ?", id).changes > 0;

export function saveSection(walletId: number, name: string, ts: number, section: Section) {
  // The wallet may have been removed while it was being read.
  run(
    `INSERT INTO sections SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM wallets WHERE id = ?)
     ON CONFLICT(wallet_id, name) DO UPDATE SET ts = excluded.ts, payload = excluded.payload`,
    walletId,
    name,
    ts,
    JSON.stringify(section),
    walletId,
  );
}
export const loadSections = (walletId: number) =>
  all<{ name: string; payload: string }>("SELECT name, payload FROM sections WHERE wallet_id = ?", walletId).map(
    (r) => ({ name: r.name, section: JSON.parse(r.payload) as Section }),
  );

export function saveSnapshot(ts: number, perWallet: Record<number, number>) {
  for (const [id, value] of Object.entries(perWallet)) {
    run(
      "INSERT OR REPLACE INTO snapshots SELECT ?, id, ? FROM wallets WHERE id = ?",
      ts,
      value,
      Number(id),
    );
  }
}
/** Net worth over time across current wallets, thinned to one reading per bucket. */
export const listSnapshots = (since: number, bucketMs: number) =>
  all<{ ts: number; value: number }>(
    `WITH totals AS (
       SELECT ts, SUM(net_worth) AS value FROM snapshots WHERE ts >= ? GROUP BY ts
     )
     SELECT MAX(ts) AS ts, value FROM totals GROUP BY ts / ? ORDER BY ts`,
    since,
    bucketMs,
  ).map((r) => ({ ...r }));

/** Each wallet's first reading in the window, so a wallet added later isn't counted as a gain. */
export const firstSnapshots = (since: number) =>
  all<{ wallet_id: number; ts: number; net_worth: number }>(
    "SELECT wallet_id, MIN(ts) AS ts, net_worth FROM snapshots WHERE ts >= ? GROUP BY wallet_id",
    since,
  );

export const listAlerts = (limit = 30) =>
  all<Alert>("SELECT * FROM alerts ORDER BY id DESC LIMIT ?", limit).map((a) => ({ ...a }));
export const addAlert = (a: Omit<Alert, "id">) =>
  run(
    "INSERT INTO alerts (ts, kind, title, message, delivery) VALUES (?, ?, ?, ?, ?)",
    a.ts,
    a.kind,
    a.title,
    a.message,
    a.delivery,
  );
export const pendingAlerts = () =>
  all<Alert>("SELECT * FROM alerts WHERE delivery = 'pending' ORDER BY id").map((a) => ({ ...a }));
export const setDelivery = (id: number, delivery: Alert["delivery"]) =>
  run("UPDATE alerts SET delivery = ? WHERE id = ?", delivery, id);

export const DEFAULT_PLAN: Plan = {
  active: false,
  targetPct: 50,
  bandPct: 5,
  minTradeUsd: 100,
  minHealth: 1.5,
  ntfyTopic: "",
};
export const getPlan = (): Plan => ({ ...DEFAULT_PLAN, ...getKv<Partial<Plan>>("plan", {}) });
