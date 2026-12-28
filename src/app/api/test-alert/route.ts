import { addAlert, getPlan } from "@/lib/server/db";
import { fail } from "@/lib/server/http";
import { push } from "@/lib/server/notify";

export async function POST() {
  const { ntfyTopic } = getPlan();
  if (!ntfyTopic) return fail(400, "Save a notification topic first.");
  const alert = { kind: "test", title: "Crystal is connected", message: "Rebalance alerts will arrive here." } as const;
  try {
    await push(ntfyTopic, alert);
  } catch (error) {
    return fail(502, error instanceof Error ? error.message : "The notification service can't be reached.");
  }
  addAlert({ ...alert, ts: Date.now(), delivery: "sent" });
  return Response.json({ ok: true });
}
