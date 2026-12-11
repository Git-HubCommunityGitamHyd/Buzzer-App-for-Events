import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { getEvent } from "@/lib/events";
import { EventFields } from "@/lib/schemas";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/events/[id]">) {
  return handle(async () => {
    await requireRole("staff");
    return getEvent((await ctx.params).id);
  }, { write: false });
}

const Patch = z.object(EventFields).partial();

export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/events/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const p = await readBody(req, Patch);
    await tx(async (c) => {
      const { rowCount } = await c.query(
        `update events set name = coalesce($2, name), tagline = coalesce($3, tagline), event_date = coalesce($4, event_date),
                venue = coalesce($5, venue), show_leaderboard = coalesce($6, show_leaderboard), theme = coalesce($7, theme)
          where id = $1`,
        [id, p.name ?? null, p.tagline ?? null, p.eventDate ?? null, p.venue ?? null, p.showLeaderboard ?? null, p.theme ?? null],
      );
      if (!rowCount) throw new HttpError(404, "Event not found.");
    });
  });
}

/** Deletes an event with its teams, rounds, questions and scores. Not allowed while it's running. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/events/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    await tx(async (c) => {
      const { rows } = await c.query("select status from events where id = $1 for update", [id]);
      if (!rows[0]) throw new HttpError(404, "Event not found.");
      if (rows[0].status === "open" || rows[0].status === "live") throw new HttpError(409, "End the event before deleting it.");
      await c.query("delete from events where id = $1", [id]);
    });
  });
}
