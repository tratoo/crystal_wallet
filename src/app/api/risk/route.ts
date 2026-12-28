import { fail } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { readRisk } from "@/lib/server/risk";

export async function POST(request: Request) {
  const limited = overLimit(request);
  if (limited) return limited;
  try {
    return Response.json(await readRisk());
  } catch {
    return fail(502, "The risk score isn't available right now.");
  }
}
