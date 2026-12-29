"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { saveBtcCost } from "@/lib/client/store";
import { fmtBtc, fmtPct, fmtPrice, fmtUsd, fmtUsdShort } from "@/lib/format";
import { KEEP_PCT, LADDER, riskName, type Reached, type Risk, type RiskPoint } from "@/lib/risk";
import { btcCostSchema } from "@/lib/schema";
import { api } from "./api";
import { Section } from "./ui";

const month = (ts: number) => new Date(ts).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const day = (ts: number) => new Date(ts).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
/** These prices are estimates, so they're shown to two digits. */
const rough = (n: number) => fmtUsdShort(Number(n.toPrecision(2)));
const TICK = { fill: "#a0a0a0", fontSize: 12 };
const YEAR = 365 * 86_400_000;

const xAxis = (hide: boolean) => (
  <XAxis
    dataKey="ts"
    type="number"
    scale="time"
    domain={["dataMin", "dataMax"]}
    hide={hide}
    tickFormatter={(ts: number) => String(new Date(ts).getUTCFullYear())}
    ticks={Array.from({ length: 30 }, (_, i) => Date.UTC(2016 + i, 0, 1)).filter((t) => t < Date.now() + YEAR)}
    allowDataOverflow
    tick={TICK}
    axisLine={false}
    tickLine={false}
    minTickGap={24}
  />
);

function PointTip({ active, payload }: { active?: boolean; payload?: readonly { payload?: RiskPoint }[] }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="rounded-lg border border-line bg-raised px-3 py-2 text-sm">
      <div>{fmtPrice(p.price)}</div>
      <div>
        Score {p.score.toFixed(2)}, {riskName(p.score).toLowerCase()}
      </div>
      <div className="text-muted">{day(p.ts)}</div>
    </div>
  );
}

function Chart({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <figure>
      <figcaption className="mb-2 text-sm text-muted">{title}</figcaption>
      {children}
    </figure>
  );
}

function Charts({ risk, cost }: { risk: Risk; cost: number | null }) {
  const { points } = risk;
  const prices = points.map((p) => p.price).concat(cost ?? []);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const sold = risk.cycles.flatMap((c) => c.reached);
  const margin = { top: 8, right: 0, bottom: 0, left: 0 };
  return (
    <div className="space-y-6">
      <Chart
        title={
          <>
            Bitcoin price. <span className="mx-1 inline-block size-2 rounded-full bg-ink" aria-hidden /> marks the first day each sell level was
            reached.
            {cost !== null && " The dashed line is the average price you paid."}
          </>
        }
      >
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} syncId="risk" margin={margin}>
              <CartesianGrid vertical={false} stroke="#2a2a2a" />
              {xAxis(true)}
              <YAxis
                orientation="right"
                width={52}
                scale="log"
                domain={[low, high]}
                ticks={[1, 10, 100, 1000, 10_000, 100_000, 1_000_000, 10_000_000].filter((t) => t >= low && t <= high)}
                tickFormatter={fmtUsdShort}
                tick={TICK}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ stroke: "#707070" }} content={PointTip} />
              <Line dataKey="price" stroke="var(--btc)" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: "#161616", strokeWidth: 2 }} />
              {cost !== null && <ReferenceLine y={cost} stroke="#efefef" strokeDasharray="4 4" />}
              {sold.map((r) => (
                <ReferenceDot key={`${r.ts}-${r.score}`} x={r.ts} y={r.price} r={4.5} fill="#efefef" stroke="#161616" strokeWidth={2} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Chart>
      <Chart title="Risk score. Dashed lines are the sell levels.">
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} syncId="risk" margin={margin}>
              {LADDER.map((l) => (
                <ReferenceLine key={l.score} y={l.score} stroke="#5a5a5a" strokeDasharray="4 4" />
              ))}
              {xAxis(false)}
              <YAxis
                orientation="right"
                width={52}
                domain={[0, 1]}
                ticks={[0, 0.5, 0.6, 0.7, 0.8, 0.9]}
                interval={0}
                tickFormatter={(n: number) => n.toFixed(1)}
                tick={TICK}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ stroke: "#707070" }} content={() => null} />
              <Line dataKey="score" stroke="#efefef" strokeWidth={1.5} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: "#161616", strokeWidth: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Chart>
    </div>
  );
}

const when = (r: Reached) => `${month(r.ts)} at ${fmtPrice(r.price)}`;

/** Gain or loss in dollars, with a sign so it doesn't rely on color. */
function Gain({ usd }: { usd: number }) {
  return (
    <span className={usd >= 0 ? "text-up" : "text-down"}>
      {usd >= 0 ? "+" : ""}
      {fmtUsd(usd)}
    </span>
  );
}

function AveragePrice({ btc, btcPrice, cost }: { btc: number | null; btcPrice: number | null; cost: number | null }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("cost")).trim();
    const parsed = btcCostSchema.nullable().safeParse(text ? Number(text) : null);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    try {
      saveBtcCost(parsed.data);
      setError(null);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (cost === null || editing) {
    return (
      <form onSubmit={save} noValidate className="text-sm">
        <label htmlFor="btc-cost" className="text-muted">
          Average price you paid per bitcoin
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-muted">$</span>
          <input
            id="btc-cost"
            name="cost"
            className="field max-w-32"
            type="number"
            inputMode="decimal"
            step="any"
            defaultValue={cost ?? ""}
            aria-describedby="btc-cost-note"
          />
          <button className="btn-quiet">Save</button>
          {editing && (
            <button type="button" className="btn-quiet" onClick={() => (setEditing(false), setError(null))}>
              Cancel
            </button>
          )}
        </div>
        <p id="btc-cost-note" className="mt-2 text-muted">
          {editing ? "Leave it empty to remove it." : "Shows your gain now and at each level. Saved only in this browser."}
        </p>
        {error && (
          <p role="alert" className="mt-1 text-down">
            {error}
          </p>
        )}
      </form>
    );
  }
  const changePct = btcPrice ? (btcPrice / cost - 1) * 100 : null;
  return (
    <div>
      <div className="text-sm text-muted">Average price you paid</div>
      <div className="mt-1 flex items-center gap-3 text-2xl">
        {fmtPrice(cost)}
        <button className="text-sm text-muted underline underline-offset-4 hover:text-ink" onClick={() => setEditing(true)}>
          Change<span className="sr-only"> average price</span>
        </button>
      </div>
      {btcPrice && changePct !== null && (
        <p className="mt-1 text-sm text-muted">
          Bitcoin is {fmtPrice(btcPrice)}, {fmtPct(Math.abs(changePct))} {changePct < 0 ? "below" : "above"} that.
          {btc && (
            <>
              {" "}
              <Gain usd={btc * (btcPrice - cost)} /> on your {fmtBtc(btc)} BTC.
            </>
          )}
        </p>
      )}
    </div>
  );
}

function Levels({ risk, btc, cost }: { risk: Risk; btc: number | null; cost: number | null }) {
  const showGain = btc !== null && cost !== null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted">
          <tr className="border-b border-line">
            <th className="py-3 pr-3 text-left font-normal">Score</th>
            <th className="px-3 py-3 text-right font-normal">Sell</th>
            <th className="px-3 py-3 text-right font-normal">Estimated price</th>
            {showGain && <th className="hidden px-3 py-3 text-right font-normal sm:table-cell">Profit</th>}
            <th className="hidden py-3 pl-3 text-right font-normal sm:table-cell">Last reached</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">
          {risk.levels.map((l) => {
            const share = (l.sharePct * (100 - KEEP_PCT)) / 100;
            const gain = showGain && l.price ? <Gain usd={((btc * share) / 100) * (l.price.mid - cost)} /> : null;
            return (
              <tr key={l.score} className="align-top">
                <td className="py-3 pr-3">
                  {l.score.toFixed(2)}
                  {l.reached && <div className="text-btc">Reached</div>}
                </td>
                <td className="px-3 py-3 text-right">
                  {btc ? `${fmtBtc((btc * share) / 100)} BTC` : `${share}%`}
                  {btc ? (
                    <div className="text-muted">
                      {share}%{l.price && `, ${fmtUsd(((btc * share) / 100) * l.price.mid)}`}
                    </div>
                  ) : null}
                  {gain && <div className="sm:hidden">{gain}</div>}
                </td>
                <td className="px-3 py-3 text-right">
                  {l.price ? (
                    <>
                      {rough(l.price.mid)}
                      <div className="text-muted">
                        {rough(l.price.low)} to {rough(l.price.high)}
                      </div>
                    </>
                  ) : (
                    <span className="text-muted">Too few cases</span>
                  )}
                </td>
                {showGain && <td className="hidden px-3 py-3 text-right sm:table-cell">{gain}</td>}
                <td className="hidden py-3 pl-3 text-right text-muted sm:table-cell">{l.last ? when(l.last) : "Never"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Record({ risk }: { risk: Risk }) {
  const done = risk.cycles.filter((c) => c.vsHoldPct !== null);
  if (!done.length) return null;
  const behind = done.filter((c) => c.vsHoldPct! < 0).length;
  return (
    <div className="border-t border-line pt-4 text-sm">
      <p>
        Selling at these levels ended up behind simply holding in {behind} of {done.length} past cycles.
      </p>
      <ul className="mt-3 space-y-1.5 text-muted tabular-nums">
        {done.map((c) => (
          <li key={c.start} className="flex flex-wrap justify-between gap-x-4">
            <span>
              {month(c.start)} to {month(c.end!)}, highest score {c.peak.toFixed(2)}
            </span>
            <span className="text-ink">
              {Math.abs(c.vsHoldPct!).toFixed(0)}% {c.vsHoldPct! < 0 ? "behind" : "ahead"}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-2xl text-muted">
        Measured when the score fell back below 0.2, before fees and taxes. Recent cycles have peaked at lower scores, so the highest levels may
        not be reached.
      </p>
    </div>
  );
}

export function SellLevels({
  btc,
  btcPrice,
  cost,
}: {
  /** Null when not everything could be read. */
  btc: number | null;
  btcPrice: number | null;
  /** Average price paid, if the user entered one. */
  cost: number | null;
}) {
  const [risk, setRisk] = useState<Risk | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      api<Risk>("risk", {}).then(
        (r) => {
          if (!live) return;
          setRisk(r);
          setError(null);
        },
        (e: Error) => live && setError(e.message),
      );
    load();
    const timer = setInterval(load, 6 * 3_600_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const now = risk?.points.at(-1);
  const next = now && risk?.levels.find((l) => l.score > now.score && !l.reached);
  const held = btc && btc > 0 ? btc : null;

  return (
    <Section
      id="sell-levels"
      title="Sell levels"
      note="When bitcoin has looked expensive before, and how much to sell in steps if it does again. This is a guide, separate from your target share and its alerts."
    >
      <div className="panel space-y-6 p-5 sm:p-6">
        <div className="grid gap-6 sm:grid-cols-2">
          {risk && now ? (
            <div>
              <div className="text-sm text-muted">Bitcoin risk score, {day(now.ts)}</div>
              <div className="mt-1 text-2xl">
                {now.score.toFixed(2)} <span className="text-muted">of 1, {riskName(now.score).toLowerCase()}</span>
              </div>
              {next && (
                <p className="mt-1 text-sm text-muted">
                  Next sell level: {next.score.toFixed(2)}
                  {next.price && `, estimated around ${rough(next.price.mid)}`}.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">{error ?? "Loading the risk score…"}</p>
          )}
          <AveragePrice btc={held} btcPrice={btcPrice} cost={cost} />
        </div>
        {risk && (
          <>
            <Charts risk={risk} cost={cost} />
            <div>
              <Levels risk={risk} btc={held} cost={cost} />
              <p className="mt-3 max-w-2xl text-sm text-muted">
                {held
                  ? `Amounts are shares of the ${fmtBtc(held)} BTC you have now, including loans and pools, valued at the estimated price. ${cost === null ? "" : "Profit is against the average price you paid, before fees and taxes. "}`
                  : "Percentages are shares of your bitcoin. "}
                The last {KEEP_PCT}% is never sold. Estimated prices come from how far bitcoin had risen from its one-year low when it reached each
                score before. They&apos;re rough and move over time.
              </p>
            </div>
            <Record risk={risk} />
            <p className="text-sm text-muted">
              The score ranks six price and on-chain measures, market mood and the long-term trend against their own past. Data:{" "}
              <a className="underline underline-offset-4 hover:text-ink" href="https://charts.explore21.com" target="_blank" rel="noreferrer">
                Explore21
              </a>{" "}
              (CC BY 4.0) and{" "}
              <a
                className="underline underline-offset-4 hover:text-ink"
                href="https://alternative.me/crypto/fear-and-greed-index/"
                target="_blank"
                rel="noreferrer"
              >
                Alternative.me
              </a>
              .
            </p>
          </>
        )}
      </div>
    </Section>
  );
}
