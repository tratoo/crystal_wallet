import type { NextRequest } from "next/server";
import { listSnapshots } from "@/lib/server/db";
import { fail } from "@/lib/server/http";
import { portfolioForHistory } from "@/lib/server/monitor";
import { isRange, pastPrices, rangeDays } from "@/lib/server/prices";

export async function GET(request: NextRequest) {
  const range = request.nextUrl.searchParams.get("range");
  const basis = request.nextUrl.searchParams.get("basis");
  if (!isRange(range)) return fail(400, "Unknown range.");
  if (basis === "recorded") {
    const span = rangeDays(range) * 86_400_000;
    return Response.json(listSnapshots(Date.now() - span, Math.max(60_000, Math.floor(span / 400))));
  }
  const portfolio = portfolioForHistory();
  if (!portfolio) return Response.json([]);
  try {
    return Response.json(await pastPrices(portfolio, range));
  } catch (error) {
    console.error("[crystal] Past prices:", error);
    return fail(502, "Past prices aren't available right now.");
  }
}
