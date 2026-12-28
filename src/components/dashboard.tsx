"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fmtAgo } from "@/lib/format";
import type { Alert, Dashboard } from "@/lib/types";
import { Alerts } from "./alerts";
import { api } from "./api";
import { FlowOfFunds } from "./flow";
import { Hero } from "./hero";
import { HistoryChart } from "./history-chart";
import { Holdings } from "./holdings";
import { PlanForm } from "./plan-form";
import { Positions } from "./positions";
import { AddWallet, Wallets } from "./wallets";

const POLL_MS = 30_000;

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <path d="M16 2 27 11 16 30 5 11Z" fill="#e76624" />
      <path d="M16 2 27 11H5Z" fill="#ffb48a" />
      <path d="M11 11h10l-5 19Z" fill="#f58a4e" />
    </svg>
  );
}

function showInBrowser(alerts: Alert[]) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  for (const a of alerts) new Notification(a.title, { body: a.message, tag: `crystal-${a.id}` });
}

export function DashboardView({ initial, renderedAt }: { initial: Dashboard; renderedAt: number }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(renderedAt);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastAlert = useRef(initial.alerts[0]?.id ?? 0);

  const apply = useCallback((next: Dashboard) => {
    const fresh = next.alerts.filter((a) => a.id > lastAlert.current && a.kind !== "test");
    lastAlert.current = Math.max(lastAlert.current, next.alerts[0]?.id ?? 0);
    showInBrowser(fresh);
    setData(next);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      api<Dashboard>("portfolio").then(
        (next) => {
          apply(next);
          setError(null);
        },
        (e: Error) => setError(e.message),
      );
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [apply]);

  const check = async () => {
    setChecking(true);
    setError(null);
    try {
      apply(await api<Dashboard>("refresh", "POST"));
    } catch (e) {
      setError((e as Error).message);
    }
    setChecking(false);
  };

  const { portfolio, wallets } = data;
  const busy = checking || data.checking;

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-6">
      <header className="sticky top-0 z-10 -mx-4 mb-8 flex h-16 items-center gap-6 bg-page/95 px-4 sm:-mx-6 sm:px-6">
        <a href="#top" className="flex items-center gap-2.5 text-lg">
          <Mark /> Crystal Wallet
        </a>
        {wallets.length > 0 && (
          <>
            <nav className="ml-auto hidden gap-6 text-sm text-muted md:flex" aria-label="Sections">
              {["Positions", "Holdings", "Plan", "Wallets", "Alerts"].map((s) => (
                <a key={s} href={`#${s.toLowerCase()}`} className="hover:text-ink">
                  {s}
                </a>
              ))}
            </nav>
            <button className="btn-quiet ml-auto md:ml-0" onClick={check} disabled={busy}>
              {busy ? "Checking…" : "Check now"}
            </button>
          </>
        )}
      </header>

      <main id="top" className="space-y-16">
        {error && (
          <p role="alert" className="panel px-4 py-3 text-sm text-down">
            {error}
          </p>
        )}
        {wallets.length === 0 ? (
          <section className="mx-auto max-w-xl pt-16">
            <h1 className="text-4xl leading-tight font-light tracking-tight text-balance">
              Know when to <span className="text-btc">buy or sell bitcoin.</span>
            </h1>
            <p className="mt-4 mb-8 leading-relaxed text-muted">
              Add a public Ethereum or Solana address. Crystal adds up its tokens, loans and liquidity pools, then
              alerts you when bitcoin drifts from the share you want. It only reads: it never asks for a key and can&apos;t
              move funds.
            </p>
            <AddWallet onDone={apply} />
          </section>
        ) : (
          <>
            <div>
              <div className="mb-8 flex flex-wrap justify-between gap-2 text-sm text-muted">
                <span>
                  {wallets.length} {wallets.length === 1 ? "wallet" : "wallets"}
                </span>
                <span>{data.updatedAt ? `Updated ${fmtAgo(data.updatedAt, now)}` : "Not fully read yet"}</span>
              </div>
              {data.problems.length > 0 && (
                <details className="panel mb-8 px-4 py-3 text-sm">
                  <summary className="cursor-pointer">
                    <span className="text-warn">⚠ Some data couldn&apos;t be read.</span>{" "}
                    <span className="text-muted">Figures may be out of date, and alerts are on hold until it works.</span>
                  </summary>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
                    {data.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </details>
              )}
              {portfolio ? (
                <Hero portfolio={portfolio} plan={data.plan} change={data.change30d} />
              ) : (
                <p className="text-muted">Reading your wallets for the first time. This can take up to a minute.</p>
              )}
            </div>
            {portfolio && (
              <>
                <HistoryChart key={wallets.map((w) => w.id).join()} netWorth={portfolio.netWorth} />
                <FlowOfFunds portfolio={portfolio} />
                <Positions portfolio={portfolio} wallets={wallets} minHealth={data.plan.minHealth} />
                <Holdings portfolio={portfolio} />
              </>
            )}
            <PlanForm plan={data.plan} onDone={apply} />
            <Wallets data={data} onDone={apply} />
            <Alerts alerts={data.alerts} now={now} />
          </>
        )}
      </main>
    </div>
  );
}
