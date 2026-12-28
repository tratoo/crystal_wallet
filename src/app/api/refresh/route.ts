import { dashboard, refresh } from "@/lib/server/monitor";

export async function POST() {
  await refresh();
  return Response.json(dashboard());
}
