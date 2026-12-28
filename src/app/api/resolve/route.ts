import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { evmClient } from "@/lib/server/evm";
import { fail, readBody } from "@/lib/server/http";
import { overLimit } from "@/lib/server/limit";
import { isSolanaAddress } from "@/lib/server/solana";

const schema = z.object({ address: z.string().trim().min(1, "Enter an address.").max(255) });

/** Checks what the user typed and turns an .eth name into its address. */
export async function POST(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  const limited = overLimit(request);
  if (limited) return limited;

  let { address } = data;
  if (/^[^\s.]+(\.[^\s.]+)*\.eth$/i.test(address)) {
    const name = address;
    let resolved: string | null;
    try {
      resolved = await evmClient("ethereum").getEnsAddress({ name: name.toLowerCase() });
    } catch {
      return fail(502, `Couldn't look up ${name}. Try the 0x address.`);
    }
    if (!resolved) return fail(400, `${name} doesn't point to an address.`);
    address = resolved;
  }
  if (isAddress(address)) return Response.json({ address: getAddress(address), kind: "evm" });
  if (isSolanaAddress(address)) return Response.json({ address, kind: "solana" });
  return fail(400, "That isn't an Ethereum or Solana address. Check for a missing or changed character.");
}
