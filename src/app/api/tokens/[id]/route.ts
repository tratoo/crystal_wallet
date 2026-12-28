import { removeToken } from "@/lib/server/db";
import { fail } from "@/lib/server/http";
import { dashboard, refreshAfterChange } from "@/lib/server/monitor";

export async function DELETE(_request: Request, ctx: RouteContext<"/api/tokens/[id]">) {
  const { id } = await ctx.params;
  if (!removeToken(Number(id))) return fail(404, "That token is already gone.");
  await refreshAfterChange();
  return Response.json(dashboard());
}
