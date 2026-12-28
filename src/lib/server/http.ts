import { z } from "zod";

export const fail = (status: number, error: string) => Response.json({ error }, { status });

/**
 * Parses a JSON body. Insisting on the JSON content type stops other websites
 * from posting here: browsers won't send it cross-site without permission.
 */
export async function readBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ data: T; error?: never } | { data?: never; error: Response }> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return { error: fail(415, "Send JSON.") };
  }
  const result = schema.safeParse(await request.json().catch(() => null));
  if (result.success) return { data: result.data };
  return { error: fail(400, result.error.issues[0]?.message ?? "Invalid request.") };
}
