import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { db, HttpError } from "@/lib/db";
import { heartbeat } from "@/lib/game";

const Body = z.object({ username: z.string().trim().min(1, "Enter your team username."), password: z.string().min(1, "Enter your password.") });

/** Team sign-in. Usernames belong to an event, so only the event that is open right now is searched. */
export async function POST(req: Request) {
  return handle(async () => {
    const { username, password } = await readBody(req, Body);
    const { rows } = await db().query(
      `select t.id, t.name, t.password_hash, t.event_id
         from teams t join events e on e.id = t.event_id
        where e.status in ('open','live') and t.username = lower($1)`,
      [username],
    );
    const team = rows[0];
    if (!team) {
      const open = await db().query("select 1 from events where status in ('open','live')");
      if (!open.rowCount) throw new HttpError(409, "No event is open for sign-in right now. Ask the organisers.");
    }
    if (!team || !(await verifyPassword(password, team.password_hash)))
      throw new HttpError(401, "That username and password don't match.");
    await heartbeat(team.id);
    await setSessionCookie("team", { id: team.id, passwordHash: team.password_hash });
    return { role: "team", teamId: team.id, teamName: team.name, eventId: team.event_id };
  }, { write: false });
}
