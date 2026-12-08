import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { hashPassword, requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { rethrowTeamConflict, TeamFields } from "@/lib/schemas";

const Patch = z.object({
  name: TeamFields.name.optional(),
  username: TeamFields.username.optional(),
  password: TeamFields.password.optional(),
  color: TeamFields.color.optional(),
  members: TeamFields.members.optional(),
});

/** Changing the password signs the team out on every device (see auth.ts). */
export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/teams/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const p = await readBody(req, Patch);
    const hash = p.password ? await hashPassword(p.password) : null;
    await tx(async (c) => {
      const { rowCount } = await c
        .query(
          `update teams set name = coalesce($2, name), username = coalesce($3, username),
                  password_hash = coalesce($4, password_hash), color = coalesce($5, color), members = coalesce($6, members)
            where id = $1`,
          [id, p.name ?? null, p.username ?? null, hash, p.color ?? null, p.members ?? null],
        )
        .catch(rethrowTeamConflict);
      if (!rowCount) throw new HttpError(404, "Team not found.");
    });
  });
}

/** Removes the team with its buzzes and points. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/teams/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    await tx(async (c) => {
      const { rows: [event] } = await c.query(
        "select e.id, e.status from teams t join events e on e.id = t.event_id where t.id = $1 for update of e",
        [id],
      );
      if (!event) throw new HttpError(404, "Team not found.");
      if (event.status === "live") throw new HttpError(409, "Teams can't be deleted during a live event.");
      if (event.status === "open") {
        const other = await c.query("select 1 from teams where event_id = $1 and id <> $2 limit 1", [event.id, id]);
        if (!other.rowCount) throw new HttpError(409, "Move the event back to draft before deleting its last team.");
      }
      const removed = await c.query("delete from teams where id = $1", [id]);
      if (!removed.rowCount) throw new HttpError(404, "Team not found.");
    });
  });
}
