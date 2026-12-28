import type { ReactNode } from "react";
import type { Family } from "@/lib/types";

export const FAMILY_COLOR: Record<Family, string> = {
  BTC: "var(--btc)",
  ETH: "var(--eth)",
  SOL: "var(--sol)",
  STABLE: "var(--stable)",
  OTHER: "var(--other)",
};

export function Section({ id, title, note, children }: { id?: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section id={id}>
      <h2 className="text-2xl font-light tracking-tight">{title}</h2>
      {note && <p className="mt-1 max-w-2xl text-sm text-muted">{note}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function Dot({ family }: { family: Family }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: FAMILY_COLOR[family] }} />;
}

export function Stat({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return (
    <div>
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl ${tone ?? ""}`}>{children}</div>
    </div>
  );
}
