import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { db, HttpError } from "@/lib/db";

const Body = z.object({ username: z.string().trim().min(1, "Enter your team username."), password: z.string().min(1, "Enter your password.") });

export async function POST(req: Request) {
  return handle(async () => {
    const { username, password } = await readBody(req, Body);
    const { rows } = await db().query(
      "select id, name, password_hash from teams where lower(username) = lower($1)",
      [username],
    );
    const team = rows[0];
    if (!team || !(await verifyPassword(password, team.password_hash)))
      throw new HttpError(401, "That username and password don't match.");
    await setSessionCookie("team", { id: team.id, passwordHash: team.password_hash });
    return { role: "team", teamId: team.id, teamName: team.name };
  }, { write: false });
}
