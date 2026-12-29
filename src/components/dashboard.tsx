"use client";

import { useEffect, useState } from "react";
import { readingKey, useSaved, type Saved } from "@/lib/client/store";
import { useChecks } from "@/lib/client/use-checks";
import { fmtAgo } from "@/lib/format";
import { change } from "@/lib/history";
import { Alerts } from "./alerts";
import { FlowOfFunds } from "./flow";
import { Hero } from "./hero";
import { HistoryChart } from "./history-chart";
import { Holdings } from "./holdings";
import { PlanForm } from "./plan-form";
import { Positions } from "./positions";
import { SellLevels } from "./sell-levels";
import { AddWallet, Backup, Wallets } from "./wallets";

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <path d="M16 2 27 11 16 30 5 11Z" fill="#e76624" />
      <path d="M16 2 27 11H5Z" fill="#ffb48a" />
      <path d="M11 11h10l-5 19Z" fill="#f58a4e" />
    </svg>
  );
}

export function DashboardView() {
  const saved = useSaved();
  if (!saved) return <p className="p-8 text-sm text-muted">Loading your wallets…</p>;
  return <Loaded saved={saved} />;
}

function Loaded({ saved }: { saved: Saved }) {
  const [now, setNow] = useState(() => Date.now());
  const key = saved.wallets.length ? readingKey(saved) : null;
  const { checking, error, check, reading } = useChecks(key);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const { wallets, plan } = saved;
  const last = saved.last?.of === key ? saved.last : null;
  const problems = reading?.problems ?? [];
  const portfolio = last?.portfolio ?? reading?.portfolio ?? null;
  const time = Math.max(now, last?.at ?? 0);
  const describe = (p: (typeof problems)[number]) => {
    const wallet = wallets.find((w) => w.id === p.walletId);
    return wallet ? `${wallet.label}: ${p.what}` : p.what;
  };

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-24 sm:px-6">
      <header className="sticky top-0 z-10 -mx-4 mb-8 flex h-16 items-center gap-6 bg-page/95 px-4 sm:-mx-6 sm:px-6">
        <a href="#top" className="flex items-center gap-2.5 text-lg">
          <Mark /> Crystal Wallet
        </a>
        {wallets.length > 0 && (
          <>
            <nav className="ml-auto hidden gap-6 text-sm text-muted md:flex" aria-label="Sections">
              {["Positions", "Holdings", "Sell levels", "Plan", "Wallets", "Alerts"].map((s) => (
                <a key={s} href={`#${s.toLowerCase().replace(" ", "-")}`} className="hover:text-ink">
                  {s}
                </a>
              ))}
            </nav>
            <button className="btn-quiet ml-auto md:ml-0" onClick={() => check()} disabled={checking}>
              {checking ? "Checking…" : "Check now"}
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
              Add a public Ethereum or Solana address. Crystal Wallet adds up its tokens, loans and liquidity pools, then
              tells you when bitcoin drifts from the share you want. It never asks for a key and can&apos;t move funds. Your
              wallets are saved in this browser, and on a server only if you turn on iPhone alerts.
            </p>
            <AddWallet />
            <Backup empty />
          </section>
        ) : (
          <>
            <div>
              <div className="mb-8 flex flex-wrap justify-between gap-2 text-sm text-muted">
                <span>
                  {wallets.length} {wallets.length === 1 ? "wallet" : "wallets"}
                </span>
                <span>{last ? `Updated ${fmtAgo(last.at, time)}` : "Not fully read yet"}</span>
              </div>
              {problems.length > 0 && (
                <details className="panel mb-8 px-4 py-3 text-sm">
                  <summary className="cursor-pointer">
                    <span className="text-warn">⚠ Some data couldn&apos;t be read.</span>{" "}
                    <span className="text-muted">{last ? "Showing the last complete figures." : "Some amounts are missing from these figures."} Alerts are on
                      hold until it works.</span>
                  </summary>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
                    {problems.map((p) => (
                      <li key={describe(p)}>{describe(p)}</li>
                    ))}
                  </ul>
                </details>
              )}
              {portfolio ? (
                <Hero
                  portfolio={portfolio}
                  plan={plan}
                  complete={!!last}
                  change={change(saved.history, portfolio.perWallet, 30, time)}
                />
              ) : (
                <p className="text-muted">
                  {checking ? "Reading your wallets. This can take up to a minute." : "Your wallets haven't been read yet."}
                </p>
              )}
            </div>
            {portfolio && (
              <>
                <HistoryChart key={`${key}${!!last}`} portfolio={portfolio} history={saved.history} now={time} />
                <FlowOfFunds portfolio={portfolio} />
                <Positions portfolio={portfolio} wallets={wallets} minHealth={plan.minHealth} />
                <Holdings portfolio={portfolio} />
              </>
            )}
            <SellLevels
              btc={last && portfolio?.btcPrice ? portfolio.exposure.BTC / portfolio.btcPrice : null}
              btcPrice={portfolio?.btcPrice ?? null}
              cost={saved.btcCost}
            />
            <PlanForm saved={saved} now={time} />
            <Wallets saved={saved} perWallet={portfolio?.perWallet ?? {}} />
            <Alerts alerts={saved.alerts} now={Math.max(time, saved.alerts[0]?.ts ?? 0)} />
          </>
        )}
      </main>
    </div>
  );
}
