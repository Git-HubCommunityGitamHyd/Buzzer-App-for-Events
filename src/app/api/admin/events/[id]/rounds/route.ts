import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { listRounds, replaceRoundPrompts } from "@/lib/events";
import { deleteUnusedImages } from "@/lib/images";
import { PromptRevision, RoundFields, RoundPrompts } from "@/lib/schemas";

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

const Deck = z.object({ rounds: z.array(z.object({ id: z.uuid(), prompts: RoundPrompts, revision: PromptRevision })).min(1) });

/** Imports the deck into the first rounds in one transaction. */
export async function PUT(req: Request, ctx: RouteContext<"/api/admin/events/[id]/rounds">) {
  return handle(async () => {
    await requireRole("admin");
    const { id: eventId } = await ctx.params;
    const { rounds } = await readBody(req, Deck);
    await tx(async (c) => {
      const { rows: [event] } = await c.query("select id, status, current_round_id from events where id = $1 for update", [eventId]);
      if (!event) throw new HttpError(404, "Event not found.");
      const { rows: target } = await c.query<{ id: string }>(
        "select id from rounds where event_id = $1 order by position, created_at limit $2",
        [eventId, rounds.length],
      );
      if (rounds.some((round, i) => round.id !== target[i]?.id)) throw new HttpError(409, "The event's rounds have changed. Run the import again.");
      for (const round of rounds) await replaceRoundPrompts(c, event, round.id, round.prompts, round.revision);
    });
    await deleteUnusedImages().catch((err) => console.error("Image cleanup failed", err));
  });
}
