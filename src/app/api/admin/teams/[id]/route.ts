import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { hashPassword, requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { rethrowUniqueUsername, TeamFields } from "@/lib/schemas";

const Patch = z.object({
  name: TeamFields.name.optional(),
  username: TeamFields.username.optional(),
  password: TeamFields.password.optional(),
  color: TeamFields.color.optional(),
});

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
                  password_hash = coalesce($4, password_hash), color = coalesce($5, color)
            where id = $1`,
          [id, p.name ?? null, p.username ?? null, hash, p.color ?? null],
        )
        .catch(rethrowUniqueUsername);
      if (!rowCount) throw new HttpError(404, "Team not found.");
    });
  });
}

/** Deletes the team along with its buzzes and points in every session. */
export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/teams/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    await tx((c) => c.query("delete from teams where id = $1", [id]));
  });
}
