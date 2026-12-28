import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { addToken, listTokens } from "@/lib/server/db";
import { EVM_CHAINS, tokenMeta } from "@/lib/server/evm";
import { fail, readBody } from "@/lib/server/http";
import { dashboard, refreshAfterChange } from "@/lib/server/monitor";
import { fetchPrices } from "@/lib/server/prices";
import { isSolanaAddress, KNOWN_MINTS } from "@/lib/server/solana";

const schema = z.object({
  chain: z.enum(["ethereum", "base", "arbitrum", "optimism", "polygon", "solana"]),
  address: z.string().trim(),
});

export async function POST(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  const { chain } = data;
  if (chain === "solana" ? !isSolanaAddress(data.address) : !isAddress(data.address)) {
    return fail(400, `That isn't a token address on ${chain}.`);
  }
  const address = chain === "solana" ? data.address : getAddress(data.address);
  const builtIn =
    chain === "solana" ? address in KNOWN_MINTS : EVM_CHAINS[chain].tokens.some((t) => getAddress(t) === address);
  if (builtIn || listTokens().some((t) => t.chain === chain && t.address === address)) {
    return fail(409, "That token is already tracked.");
  }

  let symbol: string | undefined;
  try {
    const id = `${chain}:${address}`;
    const { prices, symbols } = await fetchPrices([id]);
    // Without a price every total would be wrong, and alerts would stay on hold.
    if (!prices[id]) return fail(400, "There's no reliable price for that token, so it can't be tracked.");
    symbol = chain === "solana" ? symbols[id] : (await tokenMeta(chain, [address as `0x${string}`])).get(address as `0x${string}`)?.symbol;
  } catch {
    return fail(502, "Couldn't read that token. Check the network and address.");
  }
  if (!symbol) return fail(400, "That token has no name.");
  addToken(chain, address, symbol);
  await refreshAfterChange();
  return Response.json(dashboard(), { status: 201 });
}
