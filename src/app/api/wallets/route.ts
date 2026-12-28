import { getAddress, isAddress } from "viem";
import { z } from "zod";
import { addWallet, listWallets } from "@/lib/server/db";
import { evmClient } from "@/lib/server/evm";
import { fail, readBody } from "@/lib/server/http";
import { dashboard, refreshAfterChange } from "@/lib/server/monitor";
import { isSolanaAddress } from "@/lib/server/solana";
import { shortAddress } from "@/lib/format";

const schema = z.object({
  address: z.string().trim().min(1, "Enter an address."),
  label: z.string().trim().max(40, "Keep the name under 40 characters.").default(""),
});

export async function POST(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;

  let address = data.address;
  let label = data.label;
  if (/^[^\s.]+(\.[^\s.]+)*\.eth$/i.test(address)) {
    label ||= address;
    let resolved: string | null;
    try {
      resolved = await evmClient("ethereum").getEnsAddress({ name: address.toLowerCase() });
    } catch {
      return fail(502, `Couldn't look up ${address}. Try the 0x address.`);
    }
    if (!resolved) return fail(400, `${address} doesn't point to an address.`);
    address = resolved;
  }

  const kind = isAddress(address) ? "evm" : isSolanaAddress(address) ? "solana" : null;
  if (!kind) return fail(400, "That isn't an Ethereum or Solana address. Check for a missing or changed character.");
  if (kind === "evm") address = getAddress(address);
  if (listWallets().some((w) => w.address === address)) return fail(409, "You're already tracking that wallet.");

  addWallet(label || shortAddress(address), address, kind);
  await refreshAfterChange();
  return Response.json(dashboard(), { status: 201 });
}
