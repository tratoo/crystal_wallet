"use client";

import { useEffect, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtUsd, fmtUsdShort } from "@/lib/format";
import { totals, type Snapshot } from "@/lib/history";
import type { HistoryPoint, Portfolio } from "@/lib/types";
import { api } from "./api";

const RANGES = ["7d", "1m", "3m", "1y"] as const;
const DAYS = { "7d": 7, "1m": 30, "3m": 90, "1y": 365 };
const BASES = [
  { id: "past-prices", label: "Today's holdings" },
  { id: "recorded", label: "Recorded" },
] as const;
type Range = (typeof RANGES)[number];
type Basis = (typeof BASES)[number]["id"];

function Toggle<T extends string>(props: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={props.label} className="flex rounded-lg bg-raised p-1 text-sm">
      {props.options.map((o) => (
        <button
          key={o.id}
          aria-pressed={props.value === o.id}
          onClick={() => props.onChange(o.id)}
          className={`h-8 rounded-md px-3 ${props.value === o.id ? "bg-[#383838] text-ink" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function HistoryChart({ portfolio, history, now }: { portfolio: Portfolio; history: Snapshot[]; now: number }) {
  const { netWorth } = portfolio;
  const [range, setRange] = useState<Range>("3m");
  const [basis, setBasis] = useState<Basis>("past-prices");
  const [result, setResult] = useState<{ key: string; points: HistoryPoint[]; error?: string } | null>(null);
  // The past-price line only needs redrawing when the range changes, not on every check.
  const [charted] = useState(portfolio);

  useEffect(() => {
    if (basis === "recorded") return;
    let live = true;
    const holdings = charted.holdings.slice(0, 20).map(({ priceId, amount, usd }) => ({ priceId, amount, usd }));
    api<HistoryPoint[]>("history", { range, netWorth: charted.netWorth, holdings }).then(
      (points) => live && setResult({ key: range, points }),
      (e: Error) => live && setResult({ key: range, points: [], error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [range, basis, charted]);

  const recorded = basis === "recorded";
  const loading = !recorded && result?.key !== range;
  const points = recorded ? totals(history, now - DAYS[range] * 86_400_000) : loading ? [] : (result?.points ?? []);
  const change = points.length > 1 ? points[points.length - 1].value - points[0].value : null;
  const spanDays = points.length > 1 ? (points[points.length - 1].ts - points[0].ts) / 86_400_000 : 0;
  const tick = (ts: number) =>
    new Date(ts).toLocaleString(
      "en-US",
      spanDays > 200 ? { month: "short" } : spanDays > 2 ? { month: "short", day: "numeric" } : { hour: "numeric", minute: "2-digit" },
    );

  return (
    <section className="panel p-5 sm:p-6" aria-label="Net worth over time">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm text-muted">Net worth</h2>
          <div className="mt-1 text-2xl">{fmtUsd(netWorth)}</div>
          <div className="mt-1 h-5 text-sm">
            {change !== null && (
              <span className={change >= 0 ? "text-up" : "text-down"}>
                {change >= 0 ? "↑" : "↓"} {fmtUsd(Math.abs(change))}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Toggle label="What to chart" value={basis} options={[...BASES]} onChange={setBasis} />
          <Toggle
            label="Time range"
            value={range}
            options={RANGES.map((r) => ({ id: r, label: r.toUpperCase() }))}
            onChange={setRange}
          />
        </div>
      </div>

      <div className="mt-4 h-64">
        {points.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#2a2a2a" />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickFormatter={tick}
                tick={{ fill: "#a0a0a0", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                minTickGap={60}
              />
              <YAxis
                orientation="right"
                width={58}
                domain={[(min: number) => Math.min(0, min), "auto"]}
                tickFormatter={fmtUsdShort}
                tick={{ fill: "#a0a0a0", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                tickCount={5}
              />
              <Tooltip
                cursor={{ stroke: "#707070" }}
                content={({ active, payload }) => {
                  const p = active && (payload?.[0]?.payload as HistoryPoint | undefined);
                  return p ? (
                    <div className="rounded-lg border border-line bg-raised px-3 py-2 text-sm">
                      <div>{fmtUsd(p.value)}</div>
                      <div className="text-muted">
                        {new Date(p.ts).toLocaleString("en-US", {
                          dateStyle: "medium",
                          ...(spanDays <= 8 ? { timeStyle: "short" } : {}),
                        })}
                      </div>
                    </div>
                  ) : null;
                }}
              />
              <Area
                dataKey="value"
                type="linear"
                stroke="#efefef"
                strokeWidth={2}
                fill="#efefef"
                fillOpacity={0.08}
                isAnimationActive={false}
                activeDot={{ r: 4, stroke: "#161616", strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="grid h-full place-items-center px-6 text-center text-sm text-muted">
            {loading
              ? "Loading…"
              : recorded
                ? "Crystal Wallet records your net worth every five minutes while this page is open. The line appears after the second check."
                : (result?.error ?? "There are no past prices for these holdings.")}
          </p>
        )}
      </div>
      <p className="mt-4 border-t border-line pt-4 text-sm text-muted">
        {recorded
          ? "What your wallets were actually worth each time Crystal Wallet checked. Adding a wallet shows up as a jump."
          : "What the holdings and debts you have today would have been worth at past prices. Your real balance was different if you traded or moved funds."}
      </p>
    </section>
  );
}
