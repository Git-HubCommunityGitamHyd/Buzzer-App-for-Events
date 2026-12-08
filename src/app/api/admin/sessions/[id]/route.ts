import { handle } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { db, HttpError, tx } from "@/lib/db";

/** Final standings with a per-round breakdown, plus the full scoring log. */
export async function GET(_req: Request, ctx: RouteContext<"/api/admin/sessions/[id]">) {
  return handle(async () => {
    await requireRole("staff");
    const { id } = await ctx.params;
    const pool = db();
    const session = await pool.query(
      `select id, name, status, created_at as "createdAt", started_at as "startedAt", ended_at as "endedAt"
         from sessions where id = $1`,
      [id],
    );
    if (!session.rows[0]) throw new HttpError(404, "Session not found.");
    const [teams, byRound, log] = await Promise.all([
      pool.query(
        `select t.id, t.name, t.color,
                coalesce(sum(e.points), 0)::int as score,
                count(*) filter (where e.kind in ('correct','steal_correct'))::int as correct,
                count(*) filter (where e.kind in ('wrong','steal_wrong'))::int as wrong
           from session_teams st join teams t on t.id = st.team_id
           left join score_events e on e.session_id = st.session_id and e.team_id = t.id
          where st.session_id = $1
          group by t.id order by score desc, t.name`,
        [id],
      ),
      pool.query(
        `select e.team_id as "teamId", e.round_id as "roundId", coalesce(r.name, 'Deleted round') as "roundName",
                min(r.position) as position, sum(e.points)::int as points
           from score_events e left join rounds r on r.id = e.round_id
          where e.session_id = $1 group by e.team_id, e.round_id, r.name`,
        [id],
      ),
      pool.query(
        `select e.id, e.kind, e.points, e.note, e.created_at as "createdAt", t.name as "teamName",
                coalesce(r.name, '') as "roundName", q.number as "questionNumber"
           from score_events e join teams t on t.id = e.team_id
           left join rounds r on r.id = e.round_id left join questions q on q.id = e.question_id
          where e.session_id = $1 order by e.created_at desc`,
        [id],
      ),
    ]);
    return { session: session.rows[0], teams: teams.rows, byRound: byRound.rows, log: log.rows };
  }, { write: false });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/sessions/[id]">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    await tx((c) => c.query("delete from sessions where id = $1", [id]));
  });
}
