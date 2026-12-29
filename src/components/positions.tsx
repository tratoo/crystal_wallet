import type { ReactNode } from "react";
import { capitalize, fmtAmount, fmtPct, fmtPrice, fmtUsd } from "@/lib/format";
import { liquidation } from "@/lib/liquidation";
import type { Leg, Loan, PoolRange, Portfolio, Position, Wallet } from "@/lib/types";
import { Dot, Section } from "./ui";

const DUST = 1;

function LegRow({ leg, negative }: { leg: Leg; negative?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      <Dot family={leg.family} />
      <span>
        {fmtAmount(leg.amount)} {leg.symbol}
      </span>
      <span className={`ml-auto tabular-nums ${negative ? "text-down" : "text-muted"}`}>
        {leg.price === null ? "No price" : fmtUsd(negative ? -leg.usd : leg.usd)}
      </span>
    </div>
  );
}

function LimitRow({ label, now, children }: { label: string; now?: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right tabular-nums">
        {children} {now && <span className="text-muted">(now {now})</span>}
      </dd>
    </div>
  );
}

function LoanCard({ loan, positions, wallet, minHealth }: {
  loan: Loan;
  positions: Position[];
  wallet?: string;
  minHealth: number;
}) {
  const legs = (kind: Position["kind"]) =>
    positions.filter((p) => p.loanId === loan.id && p.walletId === loan.walletId && p.kind === kind).flatMap((p) => p.legs);
  const h = loan.health;
  const [tone, word] =
    h === null ? ["text-muted", ""] : h < 1.1 ? ["text-down", "Close to liquidation"] : h < minHealth ? ["text-warn", "Low"] : ["text-up", "Healthy"];
  const supplied = legs("supplied");
  const borrowed = legs("borrowed");
  const limit = liquidation(h, supplied, borrowed);
  return (
    <article className="panel p-5">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h3>
            {loan.protocol} on {capitalize(loan.chain)}
          </h3>
          <p className="text-sm text-muted">{wallet}</p>
        </div>
        {h !== null && (
          <div className="text-right">
            <div className={`text-xl ${tone}`}>{h > 100 ? "100+" : h.toFixed(2)}</div>
            <div className="text-sm text-muted">{word}</div>
          </div>
        )}
      </header>
      <div className="mt-5 space-y-2">
        <h4 className="text-sm text-muted">Supplied</h4>
        {supplied.map((l) => (
          <LegRow key={l.priceId} leg={l} />
        ))}
      </div>
      {borrowed.length > 0 && (
        <div className="mt-5 space-y-2">
          <div className="flex justify-between gap-4 text-sm text-muted">
            <h4>Borrowed</h4>
            {limit && (
              <span className="tabular-nums">
                <span className="text-ink">{fmtPct(limit.borrowedPct)}</span> of supplied, limit {fmtPct(limit.limitPct)}
              </span>
            )}
          </div>
          {borrowed.map((l) => (
            <LegRow key={l.priceId} leg={l} negative />
          ))}
        </div>
      )}
      {limit && (
        <div className="mt-5 border-t border-line pt-4 text-sm">
          <dl className="space-y-2">
            <LimitRow label="Liquidated if supplied falls to">
              {fmtUsd(limit.collateralUsd)}
            </LimitRow>
            {limit.price && (
              <LimitRow label={`At a ${limit.price.symbol} price of`} now={fmtPrice(limit.price.now)}>
                {fmtPrice(limit.price.at)}
              </LimitRow>
            )}
          </dl>
          <p className="mt-3 text-muted">
            {limit.dropPct <= 0
              ? "This loan can be liquidated now."
              : limit.price && limit.price.at > limit.price.now
                ? `Liquidation starts if ${limit.price.symbol} rises about ${(((limit.price.at / limit.price.now) - 1) * 100).toFixed(0)}%.`
                : `Liquidation starts if the collateral loses about ${limit.dropPct.toFixed(0)}% against the debt.`}
          </p>
        </div>
      )}
    </article>
  );
}

function RangeBar({ range, pair }: { range: PoolRange; pair: string }) {
  // Prices are multiplicative, so place the marker on a log scale. The band takes the middle half.
  const [lo, hi, cur] = [range.lower, range.upper, range.current].map(Math.log);
  const at = Math.min(98, Math.max(2, 25 + ((cur - lo) / (hi - lo)) * 50));
  const num = (n: number) => (n > 1e9 ? "∞" : n < 1e-9 ? "0" : fmtAmount(n));
  return (
    <div className="mt-5">
      <div
        className="relative h-2 rounded-full bg-raised"
        role="img"
        aria-label={`Price ${num(range.current)}, range ${num(range.lower)} to ${num(range.upper)} ${pair}`}
      >
        <div className={`absolute inset-y-0 left-1/4 w-1/2 rounded-full ${range.inRange ? "bg-[#1d5c20]" : "bg-[#4a4a4a]"}`} />
        <div className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded bg-ink" style={{ left: `${at}%` }} />
      </div>
      <div className="mt-2.5 grid grid-cols-3 text-sm text-muted tabular-nums">
        <span>{num(range.lower)}</span>
        <span className="text-center text-ink">{num(range.current)}</span>
        <span className="text-right">{num(range.upper)}</span>
      </div>
    </div>
  );
}

function PoolCard({ position: p, wallet }: { position: Position; wallet?: string }) {
  const [a, b] = p.legs;
  const fees = p.fees.reduce((t, f) => t + f.usd, 0);
  return (
    <article className="panel p-5">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h3>
            {a.symbol}/{b.symbol}
          </h3>
          <p className="text-sm text-muted">
            {p.protocol} on {capitalize(p.chain)}, {wallet}
          </p>
        </div>
        <div className="text-right">
          <div className="text-xl">{fmtUsd(p.usd)}</div>
          <div className={`text-sm ${p.range?.inRange ? "text-up" : "text-warn"}`}>
            {!p.range ? "Closed" : p.range.inRange ? "● In range" : "⚠ Out of range"}
          </div>
        </div>
      </header>
      {p.range && <RangeBar range={p.range} pair={`${b.symbol} per ${a.symbol}`} />}
      <div className="mt-5 space-y-2">
        {p.legs.map((l) => (
          <LegRow key={l.priceId} leg={l} />
        ))}
      </div>
      <p className="mt-4 flex justify-between border-t border-line pt-4 text-sm text-muted">
        Uncollected fees
        <span className="text-ink tabular-nums">
          {p.feesAreMinimum && "at least "}
          {fmtUsd(fees)}
        </span>
      </p>
    </article>
  );
}

export function Positions({ portfolio: p, wallets, minHealth }: {
  portfolio: Portfolio;
  wallets: Wallet[];
  minHealth: number;
}) {
  const label = (id: number) => wallets.find((w) => w.id === id)?.label;
  const loans = p.loans
    .filter((l) => l.collateralUsd + l.debtUsd >= DUST)
    .sort((a, b) => (a.health ?? Infinity) - (b.health ?? Infinity));
  const pools = p.positions.filter((x) => x.kind === "pool" && x.usd >= DUST);
  return (
    <Section
      id="positions"
      title="Loans and pools"
      note="Reads Aave, Spark, Uniswap v3, Kamino, Orca and Raydium. Loan health is collateral against debt: at 1 the loan gets liquidated."
    >
      {loans.length + pools.length === 0 ? (
        <p className="panel px-5 py-8 text-sm text-muted">No open loans or pool positions in these wallets.</p>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          {loans.map((l) => (
            <LoanCard key={`${l.walletId}${l.id}`} loan={l} positions={p.positions} wallet={label(l.walletId)} minHealth={minHealth} />
          ))}
          {pools.map((x) => (
            <PoolCard key={`${x.walletId}${x.id}`} position={x} wallet={label(x.walletId)} />
          ))}
        </div>
      )}
    </Section>
  );
}
