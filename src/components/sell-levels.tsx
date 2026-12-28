"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtBtc, fmtPrice, fmtUsd, fmtUsdShort } from "@/lib/format";
import { KEEP_PCT, LADDER, riskName, type Reached, type Risk, type RiskPoint } from "@/lib/risk";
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

function Charts({ risk }: { risk: Risk }) {
  const { points } = risk;
  const sold = risk.cycles.flatMap((c) => c.reached);
  const margin = { top: 8, right: 0, bottom: 0, left: 0 };
  return (
    <div className="space-y-6">
      <Chart
        title={
          <>
            Bitcoin price. <span className="mx-1 inline-block size-2 rounded-full bg-ink" aria-hidden /> marks the first day each sell level was
            reached.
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
                domain={["dataMin", "dataMax"]}
                ticks={[1000, 10_000, 100_000]}
                tickFormatter={fmtUsdShort}
                tick={TICK}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip cursor={{ stroke: "#707070" }} content={PointTip} />
              <Line dataKey="price" stroke="var(--btc)" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: "#161616", strokeWidth: 2 }} />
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

function Levels({ risk, btc, btcPrice }: { risk: Risk; btc: number | null; btcPrice: number | null }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted">
          <tr className="border-b border-line">
            <th className="py-3 pr-3 text-left font-normal">Score</th>
            <th className="px-3 py-3 text-right font-normal">Sell</th>
            <th className="px-3 py-3 text-right font-normal">Estimated price</th>
            <th className="hidden py-3 pl-3 text-right font-normal sm:table-cell">Last reached</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">
          {risk.levels.map((l) => {
            const share = (l.sharePct * (100 - KEEP_PCT)) / 100;
            return (
              <tr key={l.score} className="align-top">
                <td className="py-3 pr-3">
                  {l.score.toFixed(2)}
                  {l.reached && <div className="text-btc">Reached</div>}
                </td>
                <td className="px-3 py-3 text-right">
                  {btc ? `${fmtBtc((btc * share) / 100)} BTC` : `${share}%`}
                  {btc && btcPrice ? (
                    <div className="text-muted">
                      {share}%, {fmtUsd(((btc * share) / 100) * (l.price?.mid ?? btcPrice))}
                    </div>
                  ) : null}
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

export function SellLevels({ btc, btcPrice }: { /** Null when not everything could be read. */ btc: number | null; btcPrice: number | null }) {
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
      {!risk || !now ? (
        <p className="panel p-5 text-sm text-muted">{error ?? "Loading the risk score…"}</p>
      ) : (
        <div className="panel space-y-6 p-5 sm:p-6">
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
          <Charts risk={risk} />
          <div>
            <Levels risk={risk} btc={held} btcPrice={btcPrice} />
            <p className="mt-3 max-w-2xl text-sm text-muted">
              {held
                ? `Amounts are shares of the ${fmtBtc(held)} BTC you have now, including loans and pools, valued at the estimated price. `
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
        </div>
      )}
    </Section>
  );
}
