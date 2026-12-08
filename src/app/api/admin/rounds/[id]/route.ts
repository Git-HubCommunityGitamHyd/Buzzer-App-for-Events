import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { RoundFields } from "@/lib/schemas";

const Patch = z.object({
  name: RoundFields.name.optional(),
  correctPoints: RoundFields.correctPoints.optional(),
  wrongPoints: RoundFields.wrongPoints.optional(),
  stealPoints: RoundFields.stealPoints.optional(),
  stealWrongPoints: RoundFields.stealWrongPoints.optional(),
  /** Move the round one slot up (-1) or down (1). */
  move: z.union([z.literal(-1), z.literal(1)]).optional(),
});

export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/rounds/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const p = await readBody(req, Patch);
    await tx(async (c) => {
      const { rowCount } = await c.query(
        `update rounds set name = coalesce($2, name), correct_points = coalesce($3, correct_points),
                wrong_points = coalesce($4, wrong_points), steal_points = coalesce($5, steal_points),
                steal_wrong_points = coalesce($6, steal_wrong_points)
          where id = $1`,
        [id, p.name ?? null, p.correctPoints ?? null, p.wrongPoints ?? null, p.stealPoints ?? null, p.stealWrongPoints ?? null],
      );
      if (!rowCount) throw new HttpError(404, "Round not found.");
      if (p.move) {
        // Renumber positions densely, then swap with the neighbour.
        const { rows } = await c.query<{ id: string }>("select id from rounds order by position, created_at for update");
        const ids = rows.map((r) => r.id);
        const i = ids.indexOf(id);
        const j = i + p.move;
        if (j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
        for (const [pos, rid] of ids.entries()) await c.query("update rounds set position = $2 where id = $1", [rid, pos]);
      }
    });
  });
}

/** Past points stay on the scoreboard; they just lose their round label. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/rounds/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    await tx((c) => c.query("delete from rounds where id = $1", [id]));
  });
}
