import { z } from "zod";
import { setKv } from "@/lib/server/db";
import { readBody } from "@/lib/server/http";
import { dashboard, planChanged } from "@/lib/server/monitor";

const schema = z
  .object({
    targetPct: z.number().min(0, "The target can't be negative.").max(100, "The target can't be over 100%."),
    bandPct: z.number().min(0.5, "The band must be at least 0.5 points.").max(50, "The band can't be over 50 points."),
    minTradeUsd: z.number().min(0, "The smallest trade can't be negative."),
    minHealth: z.number().min(1, "The loan warning must be 1 or more.").max(10, "The loan warning can't be over 10."),
    ntfyTopic: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{0,64}$/, "A topic can only contain letters, numbers, hyphens and underscores."),
  })
  .strict();

export async function PUT(request: Request) {
  const { data, error } = await readBody(request, schema);
  if (error) return error;
  setKv("plan", { ...data, active: true });
  await planChanged();
  return Response.json(dashboard());
}
