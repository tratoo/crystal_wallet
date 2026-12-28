import { z } from "zod";
import { tokensSchema, walletsSchema } from "@/lib/schema";
import { readBody } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { readWallets } from "@/lib/server/read";

const schema = z.object({ wallets: walletsSchema, tokens: tokensSchema });

// POST, so addresses travel in the body and stay out of URL logs.
export async function POST(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  return overLimit(request, data.wallets.length || 1) ?? Response.json(await readWallets(data.wallets, data.tokens));
}
