"use client";

import { useState, type FormEvent } from "react";
import {
  addToken,
  addWallet,
  backup,
  removeToken,
  removeWallet,
  restore,
  type Saved,
} from "@/lib/client/store";
import { capitalize, fmtUsd, shortAddress } from "@/lib/format";
import { CHAINS } from "@/lib/schema";
import type { CustomToken, Wallet } from "@/lib/types";
import { api } from "./api";
import { Section } from "./ui";

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = async (work: () => unknown) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return { busy, error, act };
}

const text = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? "").trim();

export function AddWallet() {
  const { busy, error, act } = useAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    void act(async () => {
      const typed = text(form, "address");
      const found = await api<Pick<Wallet, "address" | "kind">>("resolve", { address: typed });
      const name = typed.toLowerCase().endsWith(".eth") ? typed : shortAddress(found.address);
      addWallet({ ...found, label: text(form, "label") || name });
      form.reset();
    });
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
          {busy ? "Adding…" : "Add wallet"}
        </button>
      </div>
      <p role="alert" className="mt-3 text-sm text-down empty:hidden">
        {error}
      </p>
    </form>
  );
}

function AddToken() {
  const { busy, error, act } = useAction();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    void act(async () => {
      addToken(await api<CustomToken>("token", { chain: text(form, "chain"), address: text(form, "address") }));
      form.reset();
    });
  };
  return (
    <form onSubmit={submit} className="mt-4">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto]">
        <select name="chain" aria-label="Network" className="field">
          {CHAINS.map((c) => (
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

export function Backup({ empty = false }: { empty?: boolean }) {
  const { error, act } = useAction();
  const download = () => {
    const url = URL.createObjectURL(new Blob([backup()], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "crystal-backup.json" });
    link.click();
    URL.revokeObjectURL(url);
  };
  const open = (file: File | undefined) => {
    if (!file) return;
    if (!empty && !window.confirm("Replace the wallets, plan and history in this browser with the backup?")) return;
    void act(async () => restore(await file.text()));
  };
  return (
    <div className="mt-6 border-t border-line pt-5 text-sm">
      {!empty && (
        <p className="mb-4 max-w-2xl leading-relaxed text-muted">
          Your wallets, plan and history are saved in this browser. Clearing its data deletes them, and Safari may do so after
          about a week without a visit. A backup also moves them to another device. The file lists your addresses and can
          control your iPhone alerts, so keep it private.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!empty && (
          <button className="btn-quiet" onClick={download}>
            Save backup
          </button>
        )}
        <label className="btn-quiet cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
          Restore backup
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              open(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <p role="alert" className="mt-3 text-down empty:hidden">
        {error}
      </p>
    </div>
  );
}

export function Wallets({ saved, perWallet }: { saved: Saved; perWallet: Record<number, number> }) {
  const { error, act } = useAction();
  const [confirming, setConfirming] = useState<number | null>(null);
  return (
    <Section id="wallets" title="Wallets" note="An Ethereum address is also checked on Base, Arbitrum, Optimism and Polygon.">
      <div className="panel p-5 sm:p-6">
        <AddWallet />
        <ul className="mt-6 divide-y divide-line border-t border-line">
          {saved.wallets.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
              <div className="min-w-0">
                <div className="truncate">{w.label}</div>
                <div className="text-sm text-muted" title={w.address}>
                  {w.kind === "evm" ? "Ethereum" : "Solana"}, {shortAddress(w.address)}
                </div>
              </div>
              <div className="ml-auto tabular-nums">{w.id in perWallet ? fmtUsd(perWallet[w.id]) : ""}</div>
              {confirming === w.id ? (
                <span className="flex gap-2">
                  <button
                    className="btn-quiet text-down"
                    onClick={() => act(() => removeWallet(w.id))}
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
            On Ethereum networks Crystal Wallet looks for about 20 common tokens per network. Add any others here. On Solana it finds
            every token by itself; adding one marks it as genuine, so it counts as bitcoin, stablecoin and so on.
          </p>
          {saved.tokens.length > 0 && (
            <ul className="mt-4 space-y-2">
              {saved.tokens.map((t) => (
                <li key={t.chain + t.address} className="flex items-center gap-3">
                  {t.symbol}
                  <span className="text-muted">
                    {t.chain}, {shortAddress(t.address)}
                  </span>
                  <button className="text-muted underline underline-offset-4 hover:text-ink" onClick={() => act(() => removeToken(t))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AddToken />
        </details>
        <Backup />
      </div>
    </Section>
  );
}
