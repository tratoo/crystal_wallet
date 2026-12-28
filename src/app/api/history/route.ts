import { z } from "zod";
import { fail, readBody } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { pastPrices } from "@/lib/server/prices";

const schema = z.object({
  range: z.enum(["7d", "1m", "3m", "1y"]),
  netWorth: z.number(),
  holdings: z
    .array(
      z.object({
        priceId: z.string().max(100).regex(/^[a-z]+:[A-Za-z0-9-]+$/),
        amount: z.number(),
        usd: z.number(),
      }),
    )
    .max(20),
});

export async function POST(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  const limited = overLimit(request);
  if (limited) return limited;
  try {
    return Response.json(await pastPrices(data, data.range));
  } catch (e) {
    console.error("[crystal] Past prices:", e instanceof Error ? e.message : e);
    return fail(502, "Past prices aren't available right now.");
  }
}
