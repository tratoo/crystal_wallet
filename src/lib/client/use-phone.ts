import { useEffect, useState } from "react";
import { api } from "@/components/api";
import type { PhoneStatus } from "../types";
import { load, update, type Saved } from "./store";

const random = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

/** What the server gets to see: no wallet names, history or alerts. */
const configOf = (s: Saved, topic: string) => ({
  wallets: s.wallets.map(({ id, address, kind }) => ({ id, address, kind })),
  tokens: s.tokens,
  plan: s.plan,
  topic,
});

async function send(): Promise<void> {
  const s = load();
  if (!s.phone) return;
  const config = configOf(s, s.phone.topic);
  await api("alerts", config, "PUT", s.phone.key);
  update((now) => (now.phone ? { phone: { ...now.phone, synced: JSON.stringify(config) } } : {}));
}

export function usePhone(saved: Saved) {
  const { phone } = saved;
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = phone?.key;

  // Ask on load and after each check; put things back if the server lost them.
  const checkedAt = saved.last?.at;
  useEffect(() => {
    let live = true;
    const ask = () => api<PhoneStatus>("alerts", undefined, "GET", key);
    ask()
      .then(async (now) => {
        if (key && now.enabled && !now.watching) {
          await send();
          now = await ask();
        }
        if (live) setStatus(now);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key, checkedAt]);

  // The server's first check takes a few seconds; look again until it's done.
  const waiting = !!key && !!status?.watching && !status.lastOk && !status.failing;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      api<PhoneStatus>("alerts", undefined, "GET", key).then(setStatus, () => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [waiting, key]);

  // Pass on changed wallets, tokens or plan. Retried after each check.
  const stale = !!phone && phone.synced !== JSON.stringify(configOf(saved, phone.topic));
  useEffect(() => {
    if (!stale) return;
    const timer = setTimeout(() => {
      send().then(
        () => setError(null),
        (e: Error) => setError(`Phone alerts haven't picked up your latest changes. ${e.message}`),
      );
    }, 500);
    return () => clearTimeout(timer);
  }, [stale, saved.wallets, saved.tokens, saved.plan, checkedAt]);

  const turnOn = async () => {
    const fresh = { key: random(32), topic: `crystal-${random(12)}`, synced: null };
    await api("alerts", configOf(load(), fresh.topic), "PUT", fresh.key);
    update((s) => ({ phone: { ...fresh, synced: JSON.stringify(configOf(s, fresh.topic)) } }));
  };
  const turnOff = async () => {
    // Forget the key only once the server confirms, or its copy could never be removed.
    if (key) await api("alerts", undefined, "DELETE", key);
    update(() => ({ phone: null }));
    setError(null);
  };
  const test = () => api("alerts/test", undefined, "POST", key);

  return { phone, status, error: phone ? error : null, turnOn, turnOff, test };
}
