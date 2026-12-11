import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { deleteUnusedImages } from "@/lib/images";
import { replaceRoundPrompts } from "@/lib/events";
import { PromptRevision, RoundPrompts } from "@/lib/schemas";

const Body = z.object({ prompts: RoundPrompts, revision: PromptRevision });

/** Replaces the round's prepared questions in order. Question N asked in the round shows prompt N. */
export async function PUT(req: Request, ctx: RouteContext<"/api/admin/rounds/[id]/prompts">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const { prompts, revision } = await readBody(req, Body);
    await tx(async (c) => {
      const { rows: [event] } = await c.query(
        `select e.id, e.status, e.current_round_id from rounds r join events e on e.id = r.event_id
          where r.id = $1 for update of e`,
        [id],
      );
      if (!event) throw new HttpError(404, "Round not found.");
      await replaceRoundPrompts(c, event, id, prompts, revision);
    });
    await deleteUnusedImages().catch((err) => console.error("Image cleanup failed", err));
  });
}
