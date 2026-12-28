import { connection } from "next/server";
import { dashboard } from "@/lib/server/monitor";

export async function GET() {
  await connection();
  return Response.json(dashboard());
}
