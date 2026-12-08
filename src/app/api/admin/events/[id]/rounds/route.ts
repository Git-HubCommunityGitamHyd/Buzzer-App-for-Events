import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { listRounds } from "@/lib/events";
import { RoundFields } from "@/lib/schemas";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/events/[id]/rounds">) {
  return handle(async () => {
    await requireRole("admin");
    return { rounds: await listRounds((await ctx.params).id) };
  }, { write: false });
}

export async function POST(req: Request, ctx: RouteContext<"/api/admin/events/[id]/rounds">) {
  return handle(async () => {
    await requireRole("admin");
    const { id: eventId } = await ctx.params;
    const r = await readBody(req, z.object(RoundFields));
    return tx(async (c) => {
      const ev = await c.query("select current_round_id from events where id = $1 for update", [eventId]);
      if (!ev.rowCount) throw new HttpError(404, "Event not found.");
      const { rows } = await c.query(
        `insert into rounds (event_id, name, position, correct_points, wrong_points, steal_points, steal_wrong_points)
         values ($1, $2, (select coalesce(max(position), -1) + 1 from rounds where event_id = $1), $3, $4, $5, $6) returning id`,
        [eventId, r.name, r.correctPoints, r.wrongPoints, r.stealPoints, r.stealWrongPoints],
      );
      // An event with no round selected picks up its first round automatically.
      if (!ev.rows[0].current_round_id) await c.query("update events set current_round_id = $2 where id = $1", [eventId, rows[0].id]);
      return { id: rows[0].id };
    });
  });
}
