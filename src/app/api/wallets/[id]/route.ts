import { removeWallet } from "@/lib/server/db";
import { fail } from "@/lib/server/http";
import { dashboard } from "@/lib/server/monitor";

export async function DELETE(_request: Request, ctx: RouteContext<"/api/wallets/[id]">) {
  const { id } = await ctx.params;
  if (!removeWallet(Number(id))) return fail(404, "That wallet is already gone.");
  return Response.json(dashboard());
}
