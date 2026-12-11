// Shared wrapper for JSON route handlers: parses the body with zod, maps HttpError to a
// status code, and nudges live streams after any successful write.
import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { HttpError } from "./db";
import { poke } from "./hub";
const responseHeaders = { "Cache-Control": "private, no-store" };

export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  return parsed.data;
}

export async function handle(fn: () => Promise<unknown>, { write = true } = {}) {
  try {
    const data = await fn();
    if (write) poke();
    return Response.json(data ?? { ok: true }, { headers: responseHeaders });
  } catch (err) {
    // Let Next's own control-flow errors (dynamic rendering bail-outs, redirects) through.
    unstable_rethrow(err);
    if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status, headers: responseHeaders });
    const code = (err as { code?: string } | null)?.code;
    if (code === "22P02" || code === "22021") {
      return Response.json({ error: "Invalid identifier or text." }, { status: 400, headers: responseHeaders });
    }
    console.error(err);
    return Response.json({ error: "Something went wrong on the server." }, { status: 500, headers: responseHeaders });
  }
}
