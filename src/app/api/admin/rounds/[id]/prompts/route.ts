import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { PromptFields } from "@/lib/schemas";

const MAX_PROMPTS = 200;
const Body = z.object({ prompts: z.array(PromptFields).max(MAX_PROMPTS) });

/** Replaces the round's prepared questions in order. Question N asked in the round shows prompt N. */
export async function PUT(req: Request, ctx: RouteContext<"/api/admin/rounds/[id]/prompts">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const { prompts } = await readBody(req, Body);
    await tx(async (c) => {
      const r = await c.query("select 1 from rounds where id = $1 for update", [id]);
      if (!r.rowCount) throw new HttpError(404, "Round not found.");
      await c.query("delete from prompts where round_id = $1", [id]);
      for (const [i, p] of prompts.entries()) {
        await c.query(
          "insert into prompts (round_id, position, text, answer, options) values ($1, $2, $3, $4, $5)",
          [id, i, p.text, p.answer, p.options],
        );
      }
    });
  });
}
