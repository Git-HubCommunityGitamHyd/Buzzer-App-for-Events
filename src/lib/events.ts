// Event setup and records for the admin dashboard and the public page: events, their teams,
// rounds and prepared questions, final results, and organisation branding.
import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { db, HttpError, tx } from "./db";
import { toRound, type RoundRow } from "./game";
import type { EventStatus, PreparedQuestion } from "./types";

export type EventSummary = {
  id: string; name: string; status: EventStatus; eventDate: string; venue: string; createdAt: string;
  teamCount: number; roundCount: number; questionCount: number; leader: string | null;
};

export type EventDetails = {
  id: string; name: string; tagline: string; eventDate: string; venue: string;
  status: EventStatus; currentRoundId: string | null; showLeaderboard: boolean; theme: string; createdAt: string; startedAt: string | null; endedAt: string | null;
};

const EVENT_COLUMNS = `id, name, tagline, event_date as "eventDate", venue, status, current_round_id as "currentRoundId", show_leaderboard as "showLeaderboard", theme,
  created_at as "createdAt", started_at as "startedAt", ended_at as "endedAt"`;

/**
 * Rounds a new event starts with, from the Tech Trivia rules slide. Steal values aren't on the
 * slide, so steals earn a smaller reward with no penalty. Admins edit all of this per event.
 */
export const DEFAULT_ROUNDS = [
  { name: "Tech Basics", correctPoints: 5, wrongPoints: -3, stealPoints: 3, stealWrongPoints: 0 },
  { name: "AI, Cloud & Dev", correctPoints: 5, wrongPoints: -3, stealPoints: 3, stealWrongPoints: 0 },
  { name: "Programming", correctPoints: 10, wrongPoints: -5, stealPoints: 5, stealWrongPoints: 0 },
];

export async function listEvents(): Promise<EventSummary[]> {
  const { rows } = await db().query(
    `select e.id, e.name, e.status, e.event_date as "eventDate", e.venue, e.created_at as "createdAt",
            (select count(*) from teams t where t.event_id = e.id)::int as "teamCount",
            (select count(*) from rounds r where r.event_id = e.id)::int as "roundCount",
            (select count(*) from questions q where q.event_id = e.id)::int as "questionCount",
            (select t.name from teams t left join score_events s on s.team_id = t.id and s.event_id = e.id
              where t.event_id = e.id and exists (select 1 from score_events where event_id = e.id)
              group by t.id order by coalesce(sum(s.points), 0) desc, t.name, t.id limit 1) as leader
       from events e
      order by (e.status in ('open','live')) desc, e.created_at desc`,
  );
  return rows;
}

export async function getEvent(id: string): Promise<EventDetails> {
  const { rows } = await db().query(`select ${EVENT_COLUMNS} from events where id = $1`, [id]);
  if (!rows[0]) throw new HttpError(404, "Event not found.");
  return rows[0];
}

/** Creates a draft event. Rounds and prepared questions can be copied from an earlier event. */
export async function createEvent(input: { name: string; copyRoundsFrom?: string }) {
  return tx(async (c) => {
    const { rows } = await c.query("insert into events (name) values ($1) returning id", [input.name]);
    const id = rows[0].id as string;
    if (input.copyRoundsFrom) {
      const source = await c.query("select 1 from events where id = $1 for update", [input.copyRoundsFrom]);
      if (!source.rowCount) throw new HttpError(404, "Event to copy not found.");
      const src = await c.query("select id from rounds where event_id = $1 order by position, created_at", [input.copyRoundsFrom]);
      if (!src.rowCount) throw new HttpError(400, "That event has no rounds to copy.");
      for (const r of src.rows) {
        const copy = await c.query(
          `insert into rounds (event_id, name, position, correct_points, wrong_points, steal_points, steal_wrong_points)
           select $1, name, position, correct_points, wrong_points, steal_points, steal_wrong_points from rounds where id = $2
           returning id`,
          [id, r.id],
        );
        await c.query(
          "insert into prompts (round_id, position, text, answer, options, image_id) select $1, position, text, answer, options, image_id from prompts where round_id = $2",
          [copy.rows[0].id, r.id],
        );
      }
    } else {
      for (const [position, d] of DEFAULT_ROUNDS.entries()) {
        await c.query(
          `insert into rounds (event_id, name, position, correct_points, wrong_points, steal_points, steal_wrong_points)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [id, d.name, position, d.correctPoints, d.wrongPoints, d.stealPoints, d.stealWrongPoints],
        );
      }
    }
    return id;
  });
}

export type EventTeam = { id: string; name: string; username: string; color: string; sound: string; members: string[]; firstSeen: string | null };
export type EventRound = Awaited<ReturnType<typeof listRounds>>[number];
export type ScoreKind = "correct" | "wrong" | "steal_correct" | "steal_wrong" | "adjust";
export type EventResults = {
  teams: { id: string; name: string; color: string; members: string[]; score: number; correct: number; wrong: number }[];
  byRound: { teamId: string; roundId: string | null; roundName: string; position: number | null; points: number }[];
  log: { id: string; kind: ScoreKind; points: number; note: string; createdAt: string; teamName: string; roundName: string; questionNumber: number | null }[];
};

export async function listTeams(eventId: string): Promise<EventTeam[]> {
  const { rows } = await db().query<EventTeam>(
    `select id, name, username, color, sound, members, first_seen as "firstSeen", created_at as "createdAt"
       from teams where event_id = $1 order by created_at`,
    [eventId],
  );
  return rows;
}

const promptJson = `json_build_object('text', p.text, 'answer', p.answer, 'options', p.options, 'image', p.image_id)`;
const promptRevision = (prompts: PreparedQuestion[]) => createHash("sha256").update(JSON.stringify(prompts)).digest("hex");

export async function listRounds(eventId: string) {
  const { rows } = await db().query<RoundRow & { prompts: PreparedQuestion[] }>(
    `select r.*, coalesce((select json_agg(${promptJson} order by p.position)
                            from prompts p where p.round_id = r.id), '[]') as prompts
       from rounds r where r.event_id = $1 order by r.position, r.created_at`,
    [eventId],
  );
  return rows.map((r) => ({ ...toRound(r), prompts: r.prompts, promptRevision: promptRevision(r.prompts) }));
}

/** Replace prepared questions while holding their event lock. */
export async function replaceRoundPrompts(
  c: PoolClient, event: { id: string; status: EventStatus; current_round_id: string | null }, id: string, prompts: PreparedQuestion[], revision: string,
) {
  const { rows } = await c.query<{ prompt: PreparedQuestion }>(
    `select ${promptJson} as prompt from prompts p where p.round_id = $1 order by p.position`,
    [id],
  );
  const previous = rows.map(({ prompt }) => prompt);
  if (promptRevision(previous) !== revision) {
    throw new HttpError(409, "Questions changed since you opened them. Reopen the editor or run the import again.");
  }
  if (event.status === "live" && event.current_round_id === id) {
    const { rows: [question] } = await c.query(
      "select round_id, number from questions where event_id = $1 order by created_at desc limit 1",
      [event.id],
    );
    if (question?.round_id === id) {
      const index = question.number - 1;
      if (JSON.stringify(previous[index]) !== JSON.stringify(prompts[index])) {
        throw new HttpError(409, "Move on before changing the question that's on stage.");
      }
    }
  }
  await c.query("delete from prompts where round_id = $1", [id]);
  for (const [i, p] of prompts.entries()) {
    await c.query(
      "insert into prompts (round_id, position, text, answer, options, image_id) values ($1, $2, $3, $4, $5, $6)",
      [id, i, p.text, p.answer, p.options, p.image],
    ).catch((err: unknown) => {
      if ((err as { code?: string }).code === "23503") throw new HttpError(400, "A picture didn't finish uploading. Add it again.");
      throw err;
    });
  }
}

/** Final standings with a per-round breakdown, plus the full scoring log. */
export async function eventResults(eventId: string): Promise<EventResults & { event: EventDetails }> {
  return tx(async (c) => {
    const { rows: [event] } = await c.query<EventDetails>(`select ${EVENT_COLUMNS} from events where id = $1`, [eventId]);
    if (!event) throw new HttpError(404, "Event not found.");
    const teams = await c.query<EventResults["teams"][number]>(
      `select t.id, t.name, t.color, t.members,
              coalesce(sum(s.points), 0)::int as score,
              count(s.id) filter (where s.kind in ('correct','steal_correct'))::int as correct,
              count(s.id) filter (where s.kind in ('wrong','steal_wrong'))::int as wrong
         from teams t left join score_events s on s.team_id = t.id
        where t.event_id = $1
        group by t.id order by score desc, t.name`,
      [eventId],
    );
    const byRound = await c.query<EventResults["byRound"][number]>(
      `select s.team_id as "teamId", s.round_id as "roundId", coalesce(r.name, 'Deleted round') as "roundName",
              min(r.position)::int as position, sum(s.points)::int as points
         from score_events s left join rounds r on r.id = s.round_id
        where s.event_id = $1 group by s.team_id, s.round_id, r.name`,
      [eventId],
    );
    const log = await c.query<EventResults["log"][number]>(
      `select s.id, s.kind, s.points, s.note, s.created_at as "createdAt", t.name as "teamName",
              coalesce(r.name, '') as "roundName", q.number as "questionNumber"
         from score_events s join teams t on t.id = s.team_id
         left join rounds r on r.id = s.round_id left join questions q on q.id = s.question_id
        where s.event_id = $1 order by s.created_at desc`,
      [eventId],
    );
    return { event, teams: teams.rows, byRound: byRound.rows, log: log.rows };
  }, { readOnly: true });
}

export type OrgSettings = { orgName: string; orgUrl: string };

export async function getOrg(): Promise<OrgSettings> {
  const { rows } = await db().query(`select org_name as "orgName", org_url as "orgUrl" from app_state where id = 1`);
  return rows[0];
}

/**
 * The event the public page talks about: the one teams can sign in to, otherwise the most
 * recently created draft (an upcoming event being set up).
 */
export async function getFeaturedEvent() {
  const { rows } = await db().query(
    `select ${EVENT_COLUMNS} from events
      where status in ('open','live','draft')
      order by (status in ('open','live')) desc, created_at desc limit 1`,
  );
  const event = rows[0] as EventDetails | undefined;
  if (!event) return null;
  const rounds = await db().query<RoundRow>("select * from rounds where event_id = $1 order by position, created_at", [event.id]);
  return { event, rounds: rounds.rows.map(toRound) };
}
