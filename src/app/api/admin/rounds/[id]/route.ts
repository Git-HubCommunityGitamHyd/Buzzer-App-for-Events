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
  /** Move the round one slot up (-1) or down (1) within its event. */
  move: z.union([z.literal(-1), z.literal(1)]).optional(),
});

/** Point changes apply to answers scored afterwards; points already given keep their value. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/rounds/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const p = await readBody(req, Patch);
    await tx(async (c) => {
      const event = await c.query(
        "select e.id from rounds r join events e on e.id = r.event_id where r.id = $1 for update of e",
        [id],
      );
      if (!event.rowCount) throw new HttpError(404, "Round not found.");
      const { rows } = await c.query(
        `update rounds set name = coalesce($2, name), correct_points = coalesce($3, correct_points),
                wrong_points = coalesce($4, wrong_points), steal_points = coalesce($5, steal_points),
                steal_wrong_points = coalesce($6, steal_wrong_points)
          where id = $1 returning event_id`,
        [id, p.name ?? null, p.correctPoints ?? null, p.wrongPoints ?? null, p.stealPoints ?? null, p.stealWrongPoints ?? null],
      );
      if (!rows[0]) throw new HttpError(404, "Round not found.");
      if (p.move) {
        // Renumber the event's rounds densely, then swap with the neighbour.
        const { rows: all } = await c.query<{ id: string }>(
          "select id from rounds where event_id = $1 order by position, created_at for update",
          [rows[0].event_id],
        );
        const ids = all.map((r) => r.id);
        const i = ids.indexOf(id);
        const j = i + p.move;
        if (j >= 0 && j < ids.length) [ids[i], ids[j]] = [ids[j], ids[i]];
        for (const [pos, rid] of ids.entries()) await c.query("update rounds set position = $2 where id = $1", [rid, pos]);
      }
    });
  });
}

/** Points already scored in this round stay on the board, labelled as a deleted round. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/rounds/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    await tx(async (c) => {
      const { rows } = await c.query(
        `select e.id, e.status, e.current_round_id
           from rounds r join events e on e.id = r.event_id where r.id = $1 for update of e`,
        [id],
      );
      if (!rows[0]) throw new HttpError(404, "Round not found.");
      if (rows[0].status === "live" && rows[0].current_round_id === id) {
        throw new HttpError(409, "Switch rounds on the host screen before deleting the live round.");
      }
      const removed = await c.query("delete from rounds where id = $1", [id]);
      if (!removed.rowCount) throw new HttpError(404, "Round not found.");
      // Keep a round selected if the deleted one was current.
      await c.query(
        `update events set current_round_id = (select id from rounds where event_id = $1 order by position, created_at limit 1)
          where id = $1 and current_round_id is null`,
        [rows[0].id],
      );
    });
  });
}
