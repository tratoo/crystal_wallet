import { fail } from "./http";

const WINDOW_MS = 60_000;
/** Budget units per minute. Reading one wallet costs 1, as does any other lookup. */
const PER_VISITOR = 60;
/** The visitor address comes from a header that can be forged, so there's a ceiling for everyone together. */
const FOR_EVERYONE = 600;

let windowStart = 0;
let total = 0;
const visitors = new Map<string, number>();

/** Returns an error response when the caller should slow down. */
export function overLimit(request: Request, cost = 1): Response | null {
  const now = Date.now();
  if (now - windowStart >= WINDOW_MS) {
    windowStart = now;
    total = 0;
    visitors.clear();
  }
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "direct";
  const used = visitors.get(visitor) ?? 0;
  if (used + cost > PER_VISITOR || total + cost > FOR_EVERYONE) {
    return fail(429, "Too many checks at once. Wait a minute and try again.");
  }
  visitors.set(visitor, used + cost);
  total += cost;
  return null;
}
