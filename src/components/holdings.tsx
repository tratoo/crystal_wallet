"use client";

import { useState } from "react";
import { FAMILY_NAME } from "@/lib/families";
import { fmtAmount, fmtPrice, fmtUsd } from "@/lib/format";
import type { Family, Portfolio } from "@/lib/types";
import { Dot, FAMILY_COLOR, Section } from "./ui";

export function Holdings({ portfolio: p }: { portfolio: Portfolio }) {
  const [showAll, setShowAll] = useState(false);
  const large = p.holdings.filter((h) => Math.abs(h.usd) >= 1);
  const rows = showAll ? p.holdings : large.slice(0, 15);
  const hidden = p.holdings.length - Math.min(large.length, 15);
  const mix = (["BTC", "ETH", "STABLE", "SOL", "OTHER"] as Family[]).filter((f) => p.exposure[f] > 0);
  const total = mix.reduce((t, f) => t + p.exposure[f], 0);

  return (
    <Section id="holdings" title="Holdings" note="Every token across wallets, loans and pools, minus what you've borrowed of it.">
      <div className="flex h-3 gap-0.5" aria-hidden>
        {mix.map((f) => (
          <div
            key={f}
            title={`${FAMILY_NAME[f]} ${fmtUsd(p.exposure[f])}`}
            className="min-w-1 rounded-sm"
            style={{ background: FAMILY_COLOR[f], flexGrow: p.exposure[f] / total, flexBasis: 0 }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        {mix.map((f) => (
          <li key={f} className="flex items-center gap-2">
            <Dot family={f} /> {FAMILY_NAME[f]}
          </li>
        ))}
      </ul>

      <div className="panel mt-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th className="px-5 py-3 text-left font-normal">Token</th>
              <th className="px-5 py-3 text-right font-normal">Amount</th>
              <th className="hidden px-5 py-3 text-right font-normal sm:table-cell">Price</th>
              <th className="px-5 py-3 text-right font-normal">Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line tabular-nums">
            {rows.map((h) => (
              <tr key={h.key}>
                <td className="px-5 py-3">
                  <span className="flex items-center gap-2.5">
                    <Dot family={h.family} />
                    <span className="max-w-32 truncate sm:max-w-60">{h.symbol}</span>
                  </span>
                </td>
                <td className="px-5 py-3 text-right">{fmtAmount(h.amount)}</td>
                <td className="hidden px-5 py-3 text-right text-muted sm:table-cell">
                  {h.price === null ? "No price" : fmtPrice(h.price)}
                </td>
                <td className={`px-5 py-3 text-right ${h.usd < 0 ? "text-down" : ""}`}>
                  {h.price === null ? "Not counted" : fmtUsd(h.usd)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hidden > 0 && (
        <button className="btn-quiet mt-4" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show ${hidden} smaller`}
        </button>
      )}
    </Section>
  );
}
