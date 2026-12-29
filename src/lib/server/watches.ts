import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AlertState, NewAlert } from "../alerts";
import type { CustomToken, Plan, WalletRef } from "../types";

/** What someone who turned on phone alerts agreed to have stored. */
export interface WatchConfig {
  wallets: WalletRef[];
  tokens: CustomToken[];
  plan: Plan;
  topic: string;
}
export interface WatchState {
  alertState: AlertState;
  /** Checks in a row that couldn't read everything. */
  failures: number;
  /** Alerts the notification service hasn't accepted yet. */
  pending: (NewAlert & { ts: number })[];
  lastOk: number | null;
}
export interface Watch {
  id: string;
  config: WatchConfig;
  state: WatchState;
  /** When the owner's browser last got in touch. */
  seen: number;
}

const NEW_STATE: WatchState = { alertState: {}, failures: 0, pending: [], lastOk: null };
const MAX_WATCHES = Number(process.env.MAX_WATCHES) || 50;

/** Phone alerts need somewhere to remember who to alert, so they're off until this is set. */
export const alertsEnabled = () => !!process.env.CRYSTAL_DB;

const shared = globalThis as unknown as { crystalWatches?: DatabaseSync };
function db() {
  if (!shared.crystalWatches) {
    const file = path.resolve(process.env.CRYSTAL_DB!);
    mkdirSync(path.dirname(file), { recursive: true });
    shared.crystalWatches = new DatabaseSync(file);
    shared.crystalWatches.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS watches (
        id TEXT PRIMARY KEY, config TEXT NOT NULL, state TEXT NOT NULL, seen INTEGER NOT NULL
      );
    `);
  }
  return shared.crystalWatches;
}

/** The browser holds the key; only its hash is stored, so a leaked database can't be used to sign in. */
export function watchId(request: Request): string | null {
  const key = request.headers.get("authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  return key ? createHash("sha256").update(key).digest("hex") : null;
}

type Row = { id: string; config: string; state: string; seen: number };
const parse = (r: Row): Watch => ({ ...r, config: JSON.parse(r.config), state: JSON.parse(r.state) });

export function getWatch(id: string): Watch | null {
  const row = db().prepare("SELECT * FROM watches WHERE id = ?").get(id) as Row | undefined;
  return row ? parse(row) : null;
}
export const listWatchIds = () =>
  (db().prepare("SELECT id FROM watches ORDER BY rowid").all() as { id: string }[]).map((r) => r.id);

/** Returns false when this server is already watching as many people as it's allowed to. */
export function saveWatch(id: string, config: WatchConfig): boolean {
  const changed = db()
    .prepare("UPDATE watches SET config = ?, seen = ? WHERE id = ?")
    .run(JSON.stringify(config), Date.now(), id).changes;
  if (changed) return true;
  const { n } = db().prepare("SELECT COUNT(*) AS n FROM watches").get() as { n: number };
  if (n >= MAX_WATCHES) return false;
  db()
    .prepare("INSERT INTO watches VALUES (?, ?, ?, ?)")
    .run(id, JSON.stringify(config), JSON.stringify(NEW_STATE), Date.now());
  return true;
}
/** Does nothing if the watch was turned off meanwhile. */
export const saveState = (id: string, state: WatchState) =>
  db().prepare("UPDATE watches SET state = ? WHERE id = ?").run(JSON.stringify(state), id);
export const touchWatch = (id: string) =>
  db().prepare("UPDATE watches SET seen = ? WHERE id = ?").run(Date.now(), id);
export function deleteWatch(id: string) {
  db().prepare("DELETE FROM watches WHERE id = ?").run(id);
  // Otherwise the deleted addresses would linger in the write-ahead log.
  db().exec("PRAGMA wal_checkpoint(TRUNCATE)");
}
