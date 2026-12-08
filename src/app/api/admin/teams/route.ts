import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { hashPassword, requireRole } from "@/lib/auth";
import { db, tx } from "@/lib/db";
import { rethrowUniqueUsername, TeamFields } from "@/lib/schemas";

export async function GET() {
  return handle(async () => {
    await requireRole("admin");
    const { rows } = await db().query(
      "select id, name, username, color, sound, created_at as \"createdAt\" from teams order by created_at",
    );
    return { teams: rows };
  }, { write: false });
}

export async function POST(req: Request) {
  return handle(async () => {
    await requireRole("admin");
    const t = await readBody(req, z.object(TeamFields));
    const hash = await hashPassword(t.password);
    return tx(async (c) => {
      const { rows } = await c
        .query("insert into teams (name, username, password_hash, color) values ($1, $2, $3, $4) returning id", [t.name, t.username, hash, t.color])
        .catch(rethrowUniqueUsername);
      return { id: rows[0].id };
    });
  });
}
