"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import type { Dashboard, Plan } from "@/lib/types";
import { api } from "./api";
import { Section } from "./ui";

const FIELDS = [
  { key: "targetPct", label: "Bitcoin target", unit: "% of net worth", hint: "Wrapped bitcoin, loans and pools all count.", min: 0, max: 100, step: 1 },
  { key: "bandPct", label: "Drift allowed", unit: "points either way", hint: "Wider means fewer, larger trades.", min: 0.5, max: 50, step: 0.5 },
  { key: "minTradeUsd", label: "Smallest trade", unit: "USD", hint: "Skip trades not worth the fees.", min: 0, max: undefined, step: 1 },
  { key: "minHealth", label: "Warn when loan health is below", unit: "", hint: "Liquidation starts at 1.", min: 1, max: 10, step: 0.05 },
] as const;

const noChange = () => () => {};
const permissionNow = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

export function PlanForm({ plan, onDone }: { plan: Plan; onDone: (d: Dashboard) => void }) {
  const [form, setForm] = useState(() => ({
    targetPct: String(plan.targetPct),
    bandPct: String(plan.bandPct),
    minTradeUsd: String(plan.minTradeUsd),
    minHealth: String(plan.minHealth),
    ntfyTopic: plan.ntfyTopic,
  }));
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const initialPermission = useSyncExternalStore(noChange, permissionNow, () => "unsupported");
  const permission = asked ?? initialPermission;

  const act = async (work: () => Promise<string>) => {
    setBusy(true);
    setStatus(null);
    try {
      setStatus({ ok: true, text: await work() });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    }
    setBusy(false);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    void act(async () => {
      onDone(
        await api<Dashboard>("plan", "PUT", {
          targetPct: Number(form.targetPct),
          bandPct: Number(form.bandPct),
          minTradeUsd: Number(form.minTradeUsd),
          minHealth: Number(form.minHealth),
          ntfyTopic: form.ntfyTopic,
        }),
      );
      return "Plan saved.";
    });
  };
  const suggestTopic = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    setForm({ ...form, ntfyTopic: `crystal-${Array.from(bytes, (b) => (b % 36).toString(36)).join("")}` });
  };

  return (
    <Section
      id="plan"
      title="Your plan"
      note="When bitcoin's share of net worth leaves the band, Crystal works out the trade that puts it back on target."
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

        <div className="mt-8 grid gap-8 border-t border-line pt-6 lg:grid-cols-2">
          <div className="text-sm">
            <label htmlFor="topic">iPhone notifications</label>
            <p className="mt-1 mb-3 leading-relaxed text-muted">
              Install the free ntfy app, subscribe to this topic, then send a test. Alerts pass through ntfy.sh, and anyone
              who knows the topic can read them, so use a random one.
            </p>
            <div className="flex gap-2">
              <input
                id="topic"
                className="field"
                placeholder="No topic yet"
                autoComplete="off"
                spellCheck={false}
                value={form.ntfyTopic}
                onChange={(e) => setForm({ ...form, ntfyTopic: e.target.value })}
              />
              <button type="button" className="btn-quiet" onClick={suggestTopic}>
                Create one
              </button>
            </div>
          </div>
          <div className="text-sm">
            <h3>Browser notifications</h3>
            <p className="mt-1 mb-3 leading-relaxed text-muted">Shown on this computer while Crystal is open in a tab.</p>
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
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-6">
          <button className="btn-main" disabled={busy}>
            Save plan
          </button>
          {plan.ntfyTopic && plan.ntfyTopic === form.ntfyTopic && (
            <button
              type="button"
              className="btn-quiet"
              disabled={busy}
              onClick={() => act(async () => (await api("test-alert", "POST"), "Test sent. It should reach your phone in a few seconds."))}
            >
              Send test to iPhone
            </button>
          )}
          <span role="status" className={`text-sm ${status?.ok ? "text-up" : "text-down"}`}>
            {status?.text}
          </span>
        </div>
      </form>
    </Section>
  );
}
