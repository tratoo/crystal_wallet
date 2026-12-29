"use client";

import { useState } from "react";
import type { Saved } from "@/lib/client/store";
import { usePhone } from "@/lib/client/use-phone";
import { fmtAgo } from "@/lib/format";

export function PhoneAlerts({ saved, now }: { saved: Saved; now: number }) {
  const { phone, status, error, turnOn, turnOff, test } = usePhone(saved);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setResult(null);
    try {
      await work();
      setResult({ ok: true, text: done });
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  };

  const server = status && new URL(status.ntfy).host;
  return (
    <div className="text-sm">
      <h3>iPhone alerts</h3>
      {phone ? (
        <>
          <p className="mt-1 leading-relaxed text-muted">
            In the free ntfy app, subscribe to this topic{server && server !== "ntfy.sh" ? ` on ${server}` : ""}, then send
            a test. Anyone who knows the topic can read your alerts.
          </p>
          <code className="mt-3 block rounded-lg border border-line bg-raised px-3 py-2.5 break-all select-all">{phone.topic}</code>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button className="btn-quiet" disabled={busy} onClick={() => act(test, "Test sent. It should arrive in a few seconds.")}>
              Send test
            </button>
            <button
              className="btn-quiet"
              disabled={busy}
              onClick={() => act(turnOff, "Off. Your wallets and plan were deleted from the server.")}
            >
              Turn off
            </button>
          </div>
          {status && (
            <p className="mt-3 text-muted">
              {!status.enabled ? (
                <span className="text-warn">⚠ This server no longer offers phone alerts.</span>
              ) : status.failing ? (
                <span className="text-warn">⚠ The server&apos;s last check or delivery failed. It will try again.</span>
              ) : status.lastOk ? (
                `Server last checked ${fmtAgo(status.lastOk, Math.max(now, status.lastOk))}`
              ) : (
                "Waiting for the server's first check."
              )}
            </p>
          )}
        </>
      ) : (
        <>
          <p className="mt-1 mb-3 leading-relaxed text-muted">
            {status && !status.enabled
              ? "This server isn't set up to send them."
              : "Get alerts when Crystal Wallet is closed. To do that, its server has to store your wallet addresses and plan until you turn this off, and alerts pass through the ntfy app's service. Wallet names stay here."}
          </p>
          {status?.enabled && (
            <button className="btn-quiet" disabled={busy} onClick={() => act(turnOn, "On. Now subscribe in the ntfy app.")}>
              Turn on
            </button>
          )}
        </>
      )}
      <p role="status" className={`mt-3 empty:hidden ${result?.ok && !error ? "text-up" : "text-down"}`}>
        {error ?? result?.text}
      </p>
    </div>
  );
}
