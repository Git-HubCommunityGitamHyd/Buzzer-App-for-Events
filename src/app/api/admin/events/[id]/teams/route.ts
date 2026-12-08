import { randomInt } from "node:crypto";
import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { hashPassword, requireRole } from "@/lib/auth";
import { HttpError, tx } from "@/lib/db";
import { listTeams } from "@/lib/events";
import { rethrowTeamConflict, TeamFields } from "@/lib/schemas";
import { TEAM_COLORS } from "@/lib/types";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/events/[id]/teams">) {
  return handle(async () => {
    await requireRole("admin");
    return { teams: await listTeams((await ctx.params).id) };
  }, { write: false });
}

const WORDS = ["byte", "pixel", "stack", "cloud", "kernel", "octo", "commit", "merge", "lambda", "token", "vector", "socket", "cache", "patch"];
const MAX_TEAMS_PER_REQUEST = 100;

function generatePassword() {
  const pick = () => WORDS[randomInt(WORDS.length)];
  return `${pick()}-${pick()}-${randomInt(10, 100)}`;
}

function slug(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20);
  return TeamFields.username.safeParse(base).success ? base : (base ? `team-${base}` : "team");
}

// Username and password are optional: missing ones are generated. Passwords come back once
// in the response (they're stored hashed) so the admin can hand them out.
const NewTeam = z.object({
  name: TeamFields.name,
  username: TeamFields.username.optional(),
  password: TeamFields.password.optional(),
  color: TeamFields.color.optional(),
  members: TeamFields.members.default([]),
});
const Body = z.object({ teams: z.array(NewTeam).min(1).max(MAX_TEAMS_PER_REQUEST) });

export async function POST(req: Request, ctx: RouteContext<"/api/admin/events/[id]/teams">) {
  return handle(async () => {
    await requireRole("admin");
    const { id: eventId } = await ctx.params;
    const { teams } = await readBody(req, Body);
    // Hash outside the transaction: scrypt is slow on purpose.
    const prepared = await Promise.all(
      teams.map(async (t) => {
        const password = t.password ?? generatePassword();
        return { ...t, password, hash: await hashPassword(password) };
      }),
    );
    return tx(async (c) => {
      const ev = await c.query("select 1 from events where id = $1 for update", [eventId]);
      if (!ev.rowCount) throw new HttpError(404, "Event not found.");
      const existing = await c.query<{ username: string; color: string }>("select username, color from teams where event_id = $1", [eventId]);
      const usernames = new Set(existing.rows.map((r) => r.username));
      const colors = existing.rows.map((r) => r.color);
      const created = [];
      for (const t of prepared) {
        let username = t.username;
        if (!username) {
          const base = slug(t.name);
          username = base;
          for (let n = 2; usernames.has(username); n++) username = `${base}-${n}`;
        }
        usernames.add(username);
        const color = t.color ?? TEAM_COLORS.find((col) => !colors.includes(col)) ?? TEAM_COLORS[colors.length % TEAM_COLORS.length];
        colors.push(color);
        const { rows } = await c
          .query(
            `insert into teams (event_id, name, username, password_hash, color, members)
             values ($1, $2, $3, $4, $5, $6) returning id`,
            [eventId, t.name, username, t.hash, color, t.members],
          )
          .catch(rethrowTeamConflict);
        created.push({ id: rows[0].id, name: t.name, username, password: t.password });
      }
      return { created };
    });
  });
}
