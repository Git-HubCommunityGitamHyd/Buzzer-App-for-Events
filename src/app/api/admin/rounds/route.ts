import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { db, tx } from "@/lib/db";
import { toRound } from "@/lib/game";
import { RoundFields } from "@/lib/schemas";

export async function GET() {
  return handle(async () => {
    await requireRole("staff");
    const { rows } = await db().query("select * from rounds order by position, created_at");
    return { rounds: rows.map(toRound) };
  }, { write: false });
}

export async function POST(req: Request) {
  return handle(async () => {
    await requireRole("admin");
    const r = await readBody(req, z.object(RoundFields));
    return tx(async (c) => {
      const { rows } = await c.query(
        `insert into rounds (name, position, correct_points, wrong_points, steal_points, steal_wrong_points)
         values ($1, (select coalesce(max(position), -1) + 1 from rounds), $2, $3, $4, $5) returning id`,
        [r.name, r.correctPoints, r.wrongPoints, r.stealPoints, r.stealWrongPoints],
      );
      return { id: rows[0].id };
    });
  });
}
