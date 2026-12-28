import { z } from "zod";
import { planSchema, tokensSchema, walletsSchema } from "@/lib/schema";
import { fail, readBody } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { checkWatch } from "@/lib/server/monitor";
import { ntfyUrl } from "@/lib/server/notify";
import { alertsEnabled, deleteWatch, getWatch, saveWatch, touchWatch, watchId } from "@/lib/server/watches";
import type { PhoneStatus } from "@/lib/types";

const schema = z.object({
  wallets: walletsSchema,
  tokens: tokensSchema,
  plan: planSchema,
  topic: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, "That notification topic isn't valid."),
});

export async function GET(request: Request) {
  const id = watchId(request);
  const limited = overLimit(request);
  if (limited) return limited;
  const enabled = alertsEnabled();
  const watch = enabled && id ? getWatch(id) : null;
  if (watch) touchWatch(watch.id);
  return Response.json({
    enabled,
    ntfy: ntfyUrl(),
    watching: !!watch,
    lastOk: watch?.state.lastOk ?? null,
    failing: !!watch && (watch.state.failures > 0 || watch.state.pending.length > 0),
  } satisfies PhoneStatus);
}

export async function PUT(request: Request) {
  const id = watchId(request);
  if (!id) return fail(401, "Turn phone alerts off and on again.");
  if (!alertsEnabled()) return fail(404, "This server doesn't offer phone alerts.");
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  const limited = overLimit(request, data.wallets.length || 1);
  if (limited) return limited;
  if (!saveWatch(id, data)) return fail(503, "This server has no room for more phone alerts.");
  void checkWatch(id);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const id = watchId(request);
  if (!id) return fail(401, "That key isn't valid.");
  if (alertsEnabled()) deleteWatch(id);
  return Response.json({ ok: true });
}
