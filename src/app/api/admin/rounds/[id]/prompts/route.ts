import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { deleteUnusedImages } from "@/lib/images";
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
      const { rows: [event] } = await c.query(
        `select e.id, e.status, e.current_round_id from rounds r join events e on e.id = r.event_id
          where r.id = $1 for update of e`,
        [id],
      );
      if (!event) throw new HttpError(404, "Round not found.");
      if (event.status === "live" && event.current_round_id === id) {
        const { rows: [question] } = await c.query(
          "select round_id, number from questions where event_id = $1 order by created_at desc limit 1",
          [event.id],
        );
        if (question?.round_id === id) {
          const index = question.number - 1;
          const { rows: [current] } = await c.query(
            "select text, answer, options, image_id as image from prompts where round_id = $1 order by position offset $2 limit 1",
            [id, index],
          );
          if (JSON.stringify(current) !== JSON.stringify(prompts[index])) {
            throw new HttpError(409, "Move on before changing the question that's on stage.");
          }
        }
      }
      await c.query("delete from prompts where round_id = $1", [id]);
      for (const [i, p] of prompts.entries()) {
        await c.query(
          "insert into prompts (round_id, position, text, answer, options, image_id) values ($1, $2, $3, $4, $5, $6)",
          [id, i, p.text, p.answer, p.options, p.image],
        );
      }
    }).catch((err) => {
      if ((err as { code?: string }).code === "23503") throw new HttpError(400, "A picture didn't finish uploading. Add it again.");
      throw err;
    });
    await deleteUnusedImages().catch((err) => console.error("Image cleanup failed", err));
  });
}
