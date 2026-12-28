"use client";

import { useState, type FormEvent } from "react";
import { capitalize, fmtUsd, shortAddress } from "@/lib/format";
import type { Dashboard } from "@/lib/types";
import { api } from "./api";
import { Section } from "./ui";

type Done = (d: Dashboard) => void;

function useSubmit(onDone: Done) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    setError(null);
    try {
      onDone(await api<Dashboard>(path, method, body));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, send };
}

export function AddWallet({ onDone }: { onDone: Done }) {
  const { busy, error, send } = useSubmit(onDone);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (await send("wallets", "POST", values)) form.reset();
  };
  return (
    <form onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-[1fr_11rem_auto] sm:items-end">
        <label className="text-sm">
          Address
          <input name="address" required autoComplete="off" spellCheck={false} placeholder="0x…, name.eth or Solana" className="field mt-2" />
        </label>
        <label className="text-sm">
          Name (optional)
          <input name="label" maxLength={40} autoComplete="off" placeholder="Main wallet" className="field mt-2" />
        </label>
        <button className="btn-main" disabled={busy}>
          {busy ? "Reading wallet…" : "Add wallet"}
        </button>
      </div>
      <p role="alert" className="mt-3 text-sm text-down empty:hidden">
        {error}
      </p>
    </form>
  );
}

function AddToken({ onDone }: { onDone: Done }) {
  const { busy, error, send } = useSubmit(onDone);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (await send("tokens", "POST", Object.fromEntries(new FormData(form)))) form.reset();
  };
  return (
    <form onSubmit={submit} className="mt-4">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto]">
        <select name="chain" aria-label="Network" className="field">
          {["ethereum", "base", "arbitrum", "optimism", "polygon", "solana"].map((c) => (
            <option key={c} value={c}>
              {capitalize(c)}
            </option>
          ))}
        </select>
        <input name="address" required aria-label="Token contract address" placeholder="Token contract address" autoComplete="off" spellCheck={false} className="field" />
        <button className="btn-quiet" disabled={busy}>
          {busy ? "Adding…" : "Add token"}
        </button>
      </div>
      <p role="alert" className="mt-3 text-sm text-down empty:hidden">
        {error}
      </p>
    </form>
  );
}

export function Wallets({ data, onDone }: { data: Dashboard; onDone: Done }) {
  const { busy, error, send } = useSubmit(onDone);
  const [confirming, setConfirming] = useState<number | null>(null);
  return (
    <Section id="wallets" title="Wallets" note="An Ethereum address is also checked on Base, Arbitrum, Optimism and Polygon.">
      <div className="panel p-5 sm:p-6">
        <AddWallet onDone={onDone} />
        <ul className="mt-6 divide-y divide-line border-t border-line">
          {data.wallets.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
              <div className="min-w-0">
                <div className="truncate">{w.label}</div>
                <div className="text-sm text-muted" title={w.address}>
                  {w.kind === "evm" ? "Ethereum" : "Solana"}, {shortAddress(w.address)}
                </div>
              </div>
              <div className="ml-auto tabular-nums">{data.portfolio ? fmtUsd(data.portfolio.perWallet[w.id] ?? 0) : ""}</div>
              {confirming === w.id ? (
                <span className="flex gap-2">
                  <button
                    className="btn-quiet text-down"
                    disabled={busy}
                    onClick={() => send(`wallets/${w.id}`, "DELETE").then(() => setConfirming(null))}
                  >
                    Remove with history
                  </button>
                  <button className="btn-quiet" onClick={() => setConfirming(null)}>
                    Keep
                  </button>
                </span>
              ) : (
                <button className="btn-quiet" aria-label={`Remove ${w.label}`} onClick={() => setConfirming(w.id)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        <p role="alert" className="text-sm text-down empty:hidden">
          {error}
        </p>
        <details className="border-t border-line pt-5 text-sm">
          <summary className="cursor-pointer">Missing a token?</summary>
          <p className="mt-3 max-w-2xl leading-relaxed text-muted">
            On Ethereum networks Crystal looks for about 20 common tokens per network. Add any others here. On Solana it finds
            every token by itself; adding one marks it as genuine, so it counts as bitcoin, stablecoin and so on.
          </p>
          {data.tokens.length > 0 && (
            <ul className="mt-4 space-y-2">
              {data.tokens.map((t) => (
                <li key={t.id} className="flex items-center gap-3">
                  {t.symbol}
                  <span className="text-muted">
                    {t.chain}, {shortAddress(t.address)}
                  </span>
                  <button className="text-muted underline underline-offset-4 hover:text-ink" disabled={busy} onClick={() => send(`tokens/${t.id}`, "DELETE")}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AddToken onDone={onDone} />
        </details>
      </div>
    </Section>
  );
}
