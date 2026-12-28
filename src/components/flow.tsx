import { fmtRate, fmtUsd } from "@/lib/format";
import type { Portfolio } from "@/lib/types";
import { Section } from "./ui";

interface Node {
  label: string;
  value: number;
  color: string;
  dashed?: boolean;
  /** Yearly interest, e.g. "2.10%, +$540 a year". */
  interest?: string;
  tone?: string;
}

const W = 230;
const H = 96;

function Box({ x, y, node }: { x: number; y: number; node: Node }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        width={W}
        height={H}
        rx={12}
        fill="#161616"
        stroke={node.color}
        strokeOpacity={0.75}
        strokeDasharray={node.dashed ? "6 4" : undefined}
      />
      <text x={W / 2} y={node.interest ? 27 : 38} textAnchor="middle" fontSize={14} fill="#a0a0a0">
        {node.label}
      </text>
      <text x={W / 2} y={node.interest ? 53 : 64} textAnchor="middle" fontSize={20} fill="#efefef">
        {fmtUsd(node.value)}
      </text>
      {node.interest && (
        <text x={W / 2} y={79} textAnchor="middle" fontSize={13} fill={node.tone}>
          {node.interest}
        </text>
      )}
    </g>
  );
}

export function FlowOfFunds({ portfolio: p }: { portfolio: Portfolio }) {
  const wallets: Node = { label: "In wallets", value: p.byKind.wallet + p.byKind.staked, color: "#338ced" };
  const i = p.interest;
  const net = i.earnedUsd - i.paidUsd;
  const lent: Node = {
    label: "Supplied to lending",
    value: p.byKind.supplied,
    color: "#00a888",
    interest: i.earnedRate === null ? undefined : `${fmtRate(i.earnedRate)}, +${fmtUsd(i.earnedUsd)} a year`,
    tone: "#53c556",
  };
  const pools: Node = { label: "In liquidity pools", value: p.byKind.pool, color: "#d28e05" };
  const debt: Node = {
    label: "Borrowed", value: -p.byKind.borrowed || 0, color: "#eb6263",
    dashed: true,
    interest: i.paidRate === null ? undefined : `${fmtRate(i.paidRate)}, ${fmtUsd(-i.paidUsd)} a year`,
    tone: "#f07f80",
  };
  const total: Node = {
    label: "Net worth",
    value: p.netWorth,
    color: "#efefef",
    interest:
      i.earnedRate === null && i.paidRate === null ? undefined : `${net > 0 ? "+" : ""}${fmtUsd(net)} a year in interest`,
    tone: net >= 0 ? "#53c556" : "#f07f80",
  };

  const assets = [wallets, lent, pools];
  const ys = [12, 122, 232];
  const mid = ys[1] + H / 2;
  const backing = p.loans.filter((l) => l.debtUsd > 0).reduce((t, l) => t + l.collateralUsd, 0);

  return (
    <Section title="Where the money sits" note="Everything you own, minus what you owe. Interest is at today's rates, which change constantly; reward tokens, staking yield and pool fees aren't included.">
      <div className="panel hidden p-4 md:block">
        <svg
          viewBox="0 0 1100 340"
          className="w-full"
          role="img"
          aria-label={[...assets, debt, total]
            .map((n) => `${n.label} ${fmtUsd(n.value)}${n.interest ? ` (${n.interest})` : ""}`)
            .join(", ")}
        >
          <defs>
            {[...assets, debt].map((n) => (
              <marker key={n.color} id={`arrow-${n.color.slice(1)}`} viewBox="0 0 8 8" refX={7} refY={4} markerWidth={7} markerHeight={7} orient="auto">
                <path d="M0 0 8 4 0 8Z" fill={n.color} />
              </marker>
            ))}
          </defs>
          {assets.map((n, i) => {
            const y = ys[i] + H / 2;
            const end = mid + (i - 1) * 20;
            return (
              <path
                key={n.label}
                d={`M${24 + W} ${y} C 350 ${y}, 340 ${end}, ${435 - 2} ${end}`}
                fill="none"
                stroke={n.color}
                strokeWidth={1.5}
                strokeOpacity={n.value ? 1 : 0.3}
                markerEnd={`url(#arrow-${n.color.slice(1)})`}
              />
            );
          })}
          {debt.value !== 0 && (
            <>
              <path
                d={`M846 ${mid} H${435 + W + 2}`}
                fill="none"
                stroke={debt.color}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                markerEnd={`url(#arrow-${debt.color.slice(1)})`}
              />
              <text x={756} y={mid - 10} textAnchor="middle" fontSize={13} fill="#a0a0a0">
                owed back
              </text>
              <text x={846 + W / 2} y={ys[1] + H + 26} textAnchor="middle" fontSize={13} fill="#a0a0a0">
                backed by {fmtUsd(backing)} collateral
              </text>
            </>
          )}
          {assets.map((n, i) => (
            <Box key={n.label} x={24} y={ys[i]} node={n} />
          ))}
          <Box x={435} y={ys[1]} node={total} />
          <Box x={846} y={ys[1]} node={debt} />
        </svg>
      </div>
      <dl className="panel divide-y divide-line px-4 md:hidden">
        {[...assets, debt, total].map((n) => (
          <div key={n.label} className="flex justify-between py-3">
            <dt className="flex items-center gap-2.5 text-muted">
              <span className="size-2.5 rounded-full" style={{ background: n.color }} />
              {n.label}
            </dt>
            <dd className="text-right">
              {fmtUsd(n.value)}
              {n.interest && (
                <span className="block text-sm" style={{ color: n.tone }}>
                  {n.interest}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
