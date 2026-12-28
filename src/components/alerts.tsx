import { fmtAgo } from "@/lib/format";
import type { Alert } from "@/lib/types";
import { Section } from "./ui";

export function Alerts({ alerts, now }: { alerts: Alert[]; now: number }) {
  return (
    <Section id="alerts" title="Alerts" note="Crystal Wallet checks every five minutes while this page is open. iPhone alerts sent while it was closed aren't listed here.">
      {alerts.length === 0 ? (
        <p className="panel px-5 py-8 text-sm text-muted">
          Nothing yet. Trades to make, weak loans and pools that go out of range will show up here.
        </p>
      ) : (
        <ul className="panel divide-y divide-line px-5">
          {alerts.map((a) => (
            <li key={a.id} className="py-4 sm:flex sm:justify-between sm:gap-8">
              <div>
                <h3>{a.title}</h3>
                <p className="mt-1 text-sm text-muted">{a.message}</p>
              </div>
              <div className="mt-2 shrink-0 text-sm text-muted sm:mt-0">{fmtAgo(a.ts, now)}</div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
