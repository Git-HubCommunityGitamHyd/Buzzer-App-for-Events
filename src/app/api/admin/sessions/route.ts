import { handle } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  return handle(async () => {
    await requireRole("staff");
    const { rows } = await db().query(
      `select s.id, s.name, s.status, s.created_at as "createdAt", s.started_at as "startedAt", s.ended_at as "endedAt",
              (select count(*) from session_teams st where st.session_id = s.id)::int as "teamCount",
              (select count(*) from questions q where q.session_id = s.id)::int as "questionCount",
              (select t.name from score_events e join teams t on t.id = e.team_id
                where e.session_id = s.id group by t.id, t.name order by sum(e.points) desc limit 1) as leader
         from sessions s order by s.created_at desc`,
    );
    return { sessions: rows };
  }, { write: false });
}
