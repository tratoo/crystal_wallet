import type { Alert } from "../types";

/** Pushes to the ntfy app. The topic name is the only secret, so treat it like a password. */
export async function push(topic: string, alert: Pick<Alert, "kind" | "title" | "message">) {
  const res = await fetch(process.env.NTFY_URL ?? "https://ntfy.sh", {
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
