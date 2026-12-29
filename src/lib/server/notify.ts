import type { NewAlert } from "../alerts";

export const ntfyUrl = () => (process.env.NTFY_URL ?? "https://ntfy.sh").replace(/\/$/, "");

/** Pushes to the ntfy app. Anyone who knows the topic can read what's sent to it. */
export async function push(topic: string, alert: Pick<NewAlert, "title" | "message"> & { kind?: NewAlert["kind"] }) {
  const res = await fetch(ntfyUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      topic,
      title: alert.title,
      message: alert.message,
      priority: alert.kind === "health" ? 5 : 4,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`The notification service answered ${res.status}`);
}
