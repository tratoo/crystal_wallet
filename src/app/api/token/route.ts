import { getAddress, isAddress, type Address } from "viem";
import { z } from "zod";
import { CHAINS } from "@/lib/schema";
import { EVM_CHAINS, tokenMeta } from "@/lib/server/evm";
import { fail, readBody } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { fetchPrices } from "@/lib/server/prices";
import { isSolanaAddress, KNOWN_MINTS } from "@/lib/server/solana";

const schema = z.object({ chain: z.enum(CHAINS), address: z.string().trim() });

/** Looks up a token the user wants to add. */
export async function POST(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  const limited = overLimit(request);
  if (limited) return limited;

  const { chain } = data;
  if (chain === "solana" ? !isSolanaAddress(data.address) : !isAddress(data.address)) {
    return fail(400, `That isn't a token address on ${chain}.`);
  }
  const address = chain === "solana" ? data.address : getAddress(data.address);
  const builtIn =
    chain === "solana" ? address in KNOWN_MINTS : EVM_CHAINS[chain].tokens.some((t) => getAddress(t) === address);
  if (builtIn) return fail(409, "That token is already tracked.");

  let symbol: string | undefined;
  try {
    const id = `${chain}:${address}`;
    const { prices, symbols } = await fetchPrices([id]);
    // Without a price every total would be wrong, and alerts would stay on hold.
    if (!prices[id]) return fail(400, "There's no reliable price for that token, so it can't be tracked.");
    symbol =
      chain === "solana" ? symbols[id] : (await tokenMeta(chain, [address as Address])).get(address as Address)?.symbol;
  } catch {
    return fail(502, "Couldn't read that token. Check the network and address.");
  }
  if (!symbol) return fail(400, "That token has no name.");
  return Response.json({ chain, address, symbol: symbol.slice(0, 40) });
}
