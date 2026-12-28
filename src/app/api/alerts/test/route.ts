import { fail } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { push } from "@/lib/server/notify";
import { alertsEnabled, getWatch, watchId } from "@/lib/server/watches";

export async function POST(request: Request) {
  const id = watchId(request);
  const limited = overLimit(request, 5);
  if (limited) return limited;
  const watch = alertsEnabled() && id ? getWatch(id) : null;
  if (!watch) return fail(404, "Phone alerts aren't on.");
  try {
    await push(watch.config.topic, { title: "Crystal Wallet is connected", message: "Your alerts will arrive here." });
  } catch {
    return fail(502, "The notification service can't be reached. Try again in a minute.");
  }
  return Response.json({ ok: true });
}
