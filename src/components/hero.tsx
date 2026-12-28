import { FAMILY_NAME } from "@/lib/families";
import { fmtAmount, fmtBtc, fmtPct, fmtPrice, fmtUsd } from "@/lib/format";
import { rebalance, type Rebalance } from "@/lib/rebalance";
import type { Change } from "@/lib/history";
import type { Family, Plan, Portfolio } from "@/lib/types";
import { FAMILY_COLOR, Stat } from "./ui";

function Headline({ r, plan }: { r: Rebalance | null; plan: Plan }) {
  const text = "text-4xl leading-[1.15] font-light tracking-tight text-balance sm:text-[2.75rem]";
  if (!r) return <h1 className={text}>Debts are larger than assets.</h1>;
  if (!plan.active)
    return (
      <h1 className={text}>
        Bitcoin is <span className="text-btc">{fmtPct(r.weightPct)}</span> of net worth.
      </h1>
    );
  if (r.action === "hold")
    return (
      <h1 className={text}>
        <span className="text-btc">Hold.</span> Nothing to trade.
      </h1>
    );
  return (
    <h1 className={text}>
      <span className="text-btc">
        {r.action === "buy" ? "Buy" : "Sell"} {fmtBtc(Math.abs(r.tradeBtc))} BTC
      </span>{" "}
      to get back to {fmtPct(plan.targetPct)}.
    </h1>
  );
}

function ShareBar({ r, plan }: { r: Rebalance; plan: Plan }) {
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const low = clamp(plan.targetPct - plan.bandPct);
  const high = clamp(plan.targetPct + plan.bandPct);
  return (
    <div className="mt-6">
      <div
        className="relative h-3"
        role="img"
        aria-label={`Bitcoin is ${fmtPct(r.weightPct)} of net worth. Target ${fmtPct(plan.targetPct)}, band ${fmtPct(low)} to ${fmtPct(high)}.`}
      >
        <div className="absolute inset-0 overflow-hidden rounded-full bg-[#3a2015]">
          <div className="h-full rounded-r bg-btc" style={{ width: `${clamp(r.weightPct)}%` }} />
        </div>
        {plan.active && (
          <>
            <div
              className="absolute -inset-y-1.5 rounded border border-white/45 bg-white/10"
              style={{ left: `${low}%`, width: `${high - low}%` }}
            />
            <div className="absolute -inset-y-1.5 w-0.5 bg-ink" style={{ left: `calc(${clamp(plan.targetPct)}% - 1px)` }} />
          </>
        )}
      </div>
      <div className="mt-3.5 flex flex-wrap justify-between gap-x-4 text-sm text-muted">
        <span>
          Bitcoin share <span className="text-ink">{fmtPct(r.weightPct)}</span>
        </span>
        {plan.active && (
          <span>
            Target <span className="text-ink">{fmtPct(plan.targetPct)}</span>, trade outside {fmtPct(low)} to {fmtPct(high)}
          </span>
        )}
      </div>
    </div>
  );
}

function Advice({ r, plan, portfolio }: { r: Rebalance; plan: Plan; portfolio: Portfolio }) {
  if (!plan.active)
    return (
      <p>
        Choose the share you want and Crystal Wallet will tell you when to trade.{" "}
        <a href="#plan" className="text-ink underline underline-offset-4">
          Set your target
        </a>
      </p>
    );
  if (r.action === "hold") {
    const bounds = [
      r.buyBelow && `buy below ${fmtPrice(r.buyBelow)}`,
      r.sellAbove && `sell above ${fmtPrice(r.sellAbove)}`,
    ].filter(Boolean);
    return bounds.length ? (
      <p>
        If only bitcoin&apos;s price moves, you&apos;d {bounds.join(" and ")}. It&apos;s {fmtPrice(portfolio.btcPrice!)} now.
      </p>
    ) : null;
  }
  return (
    <p>
      That&apos;s {fmtUsd(Math.abs(r.tradeUsd))} at {fmtPrice(portfolio.btcPrice!)}, against stablecoins.
      {r.shortfallUsd > 1 &&
        ` Your wallets hold ${fmtUsd(r.action === "buy" ? portfolio.liquid.stable : portfolio.liquid.btc)} in ${
          r.action === "buy" ? "stablecoins" : "bitcoin"
        }, so ${fmtUsd(r.shortfallUsd)} would have to come from loans, pools or other assets.`}
    </p>
  );
}

export function Hero({
  portfolio: p,
  plan,
  change,
  complete,
}: {
  portfolio: Portfolio;
  plan: Plan;
  change: Change | null;
  /** False when some reads failed: the amounts are shown, but no trade is suggested from them. */
  complete: boolean;
}) {
  const r = complete ? rebalance(p, plan) : null;
  const assets = p.byKind.wallet + p.byKind.staked + p.byKind.supplied + p.byKind.pool;
  const healths = p.loans.flatMap((l) => (l.health === null ? [] : [l.health]));
  const lowest = healths.length ? Math.min(...healths) : null;
  const units = (["BTC", "ETH", "SOL", "STABLE", "OTHER"] as Family[]).filter((f) => Math.abs(p.exposure[f]) >= 0.01);

  return (
    <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
      <div>
        {complete ? (
          <Headline r={r} plan={plan} />
        ) : (
          <h1 className="text-4xl leading-[1.15] font-light tracking-tight text-balance">
            Not everything could be read yet.
          </h1>
        )}
        {r && (
          <>
            <ShareBar r={r} plan={plan} />
            <div className="mt-5 max-w-lg text-[15px] leading-relaxed text-muted">
              <Advice r={r} plan={plan} portfolio={p} />
            </div>
          </>
        )}
      </div>

      <div>
        <div className="text-sm text-muted">Net worth</div>
        <div className="mt-1 text-5xl tracking-tight sm:text-6xl">{fmtUsd(p.netWorth)}</div>
        {change && (
          <div className="mt-2 text-sm text-muted">
            <span className={change.usd >= 0 ? "text-up" : "text-down"}>
              {change.usd >= 0 ? "↑" : "↓"} {fmtUsd(Math.abs(change.usd))}
            </span>{" "}
            since {new Date(change.since).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
          </div>
        )}
        <div className="mt-7 grid grid-cols-2 gap-6 border-t border-line pt-6 sm:grid-cols-3">
          <Stat label="Assets">{fmtUsd(assets)}</Stat>
          <Stat label="Borrowed" tone={p.byKind.borrowed ? "text-down" : ""}>
            {fmtUsd(-p.byKind.borrowed || 0)}
          </Stat>
          {lowest !== null && (
            <Stat label="Lowest loan health" tone={lowest < plan.minHealth ? "text-warn" : ""}>
              {lowest > 100 ? "100+" : lowest.toFixed(2)}
              {lowest < plan.minHealth && <span className="ml-2 text-sm">⚠ Low</span>}
            </Stat>
          )}
        </div>
      </div>

      <dl className="grid gap-x-10 gap-y-6 border-t border-line pt-8 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-5 lg:gap-x-6">
        {units.map((f) => {
          const spot = p.spot[f];
          return (
            <div key={f}>
              <dt className="text-sm text-muted">{FAMILY_NAME[f]}</dt>
              <dd className="mt-1 text-2xl tracking-tight" style={{ color: f === "OTHER" ? undefined : FAMILY_COLOR[f] }}>
                {spot ? `${fmtAmount(p.exposure[f] / spot)} ${f}` : fmtUsd(p.exposure[f])}
              </dd>
              <dd className="mt-0.5 text-sm text-muted">
                {spot && `${fmtUsd(p.exposure[f])}, `}
                {p.netWorth > 0 && fmtPct((p.exposure[f] / p.netWorth) * 100)}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
