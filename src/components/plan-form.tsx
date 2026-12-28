"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { savePlan } from "@/lib/client/use-checks";
import { planSchema } from "@/lib/schema";
import type { Saved } from "@/lib/client/store";
import { PhoneAlerts } from "./phone-alerts";
import { Section } from "./ui";

const FIELDS = [
  { key: "targetPct", label: "Bitcoin target", unit: "% of net worth", hint: "Wrapped bitcoin, loans and pools all count.", min: 0, max: 100, step: 1 },
  { key: "bandPct", label: "Drift allowed", unit: "points either way", hint: "Wider means fewer, larger trades.", min: 0.5, max: 50, step: 0.5 },
  { key: "minTradeUsd", label: "Smallest trade", unit: "USD", hint: "Skip trades not worth the fees.", min: 0, max: undefined, step: 1 },
  { key: "minHealth", label: "Warn when loan health is below", unit: "", hint: "Liquidation starts at 1.", min: 1, max: 10, step: 0.05 },
] as const;

const noChange = () => () => {};
const permissionNow = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

function BrowserAlerts() {
  const [asked, setAsked] = useState<string | null>(null);
  const initialPermission = useSyncExternalStore(noChange, permissionNow, () => "unsupported");
  const permission = asked ?? initialPermission;
  return (
    <div className="text-sm">
      <h3>Browser alerts</h3>
      <p className="mt-1 mb-3 leading-relaxed text-muted">Shown on this device while Crystal Wallet is open in a tab.</p>
      {permission === "granted" ? (
        <p className="flex h-10 items-center text-up">● On</p>
      ) : permission === "denied" ? (
        <p className="flex h-10 items-center text-muted">Blocked. Allow them in your browser&apos;s site settings.</p>
      ) : permission === "unsupported" ? (
        <p className="flex h-10 items-center text-muted">This browser doesn&apos;t support them.</p>
      ) : (
        <button type="button" className="btn-quiet" onClick={async () => setAsked(await Notification.requestPermission())}>
          Turn on
        </button>
      )}
    </div>
  );
}

export function PlanForm({ saved, now }: { saved: Saved; now: number }) {
  const { plan } = saved;
  const [form, setForm] = useState(() => ({
    targetPct: String(plan.targetPct),
    bandPct: String(plan.bandPct),
    minTradeUsd: String(plan.minTradeUsd),
    minHealth: String(plan.minHealth),
  }));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const save = (event: FormEvent) => {
    event.preventDefault();
    const parsed = planSchema.safeParse({
      active: true,
      targetPct: Number(form.targetPct),
      bandPct: Number(form.bandPct),
      minTradeUsd: Number(form.minTradeUsd),
      minHealth: Number(form.minHealth),
    });
    if (!parsed.success) return setStatus({ ok: false, text: parsed.error.issues[0].message });
    try {
      savePlan(parsed.data);
      setStatus({ ok: true, text: "Plan saved." });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <Section
      id="plan"
      title="Your plan"
      note="When bitcoin's share of net worth leaves the band, Crystal Wallet works out the trade that puts it back on target."
    >
      <form onSubmit={save} className="panel p-5 sm:p-6">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {FIELDS.map((f) => (
            <label key={f.key} className="flex flex-col text-sm">
              <span>{f.label}</span>
              <span className="mt-2 flex items-center gap-2">
                <input
                  className="field max-w-24"
                  type="number"
                  inputMode="decimal"
                  required
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  value={form[f.key]}
                  onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                />
                <span className="text-muted">{f.unit}</span>
              </span>
              <span className="mt-2 text-muted">{f.hint}</span>
            </label>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <button className="btn-main">Save plan</button>
          <span role="status" className={`text-sm ${status?.ok ? "text-up" : "text-down"}`}>
            {status?.text}
          </span>
        </div>
      </form>
      <div className="panel mt-4 grid gap-8 p-5 sm:p-6 md:grid-cols-2">
        <PhoneAlerts saved={saved} now={now} />
        <BrowserAlerts />
      </div>
    </Section>
  );
}
