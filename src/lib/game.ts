// Game engine: builds the live snapshot and applies every host / scorer / team action.
// All writes go through tx() and lock the question row, so double taps and races between
// the host, the scorer and buzzing teams resolve to one consistent result.
import "server-only";
import type { PoolClient } from "pg";
import { db, HttpError, tx, UNIQUE_VIOLATION } from "./db";
import type { Buzz, GameSnapshot, QuestionStatus, Round } from "./types";

/** A team counts as online if its device checked in within this window. */
export const ONLINE_WINDOW_SECONDS = 25;

type RoundRow = {
  id: string; name: string; position: number;
  correct_points: number; wrong_points: number; steal_points: number; steal_wrong_points: number;
};

export function toRound(r: RoundRow): Round {
  return {
    id: r.id, name: r.name, position: r.position,
    correctPoints: r.correct_points, wrongPoints: r.wrong_points,
    stealPoints: r.steal_points, stealWrongPoints: r.steal_wrong_points,
  };
}

type BuzzRow = { id: string; team_id: string; gap_ms: number; result: "correct" | "wrong" | null };

/** The buzz whose team should answer now: earliest unscored buzz, unless someone already got it right. */
function answeringBuzz(buzzes: BuzzRow[], status: QuestionStatus) {
  if (status === "closed" || buzzes.some((b) => b.result === "correct")) return null;
  return buzzes.find((b) => b.result === null) ?? null;
}

export async function buildSnapshot(): Promise<GameSnapshot> {
  const pool = db();
  const [state, rounds, session] = await Promise.all([
    pool.query("select version, event_name, show_leaderboard_to_teams from app_state where id = 1"),
    pool.query<RoundRow>("select * from rounds order by position, created_at"),
    pool.query("select id, name, status, current_round_id from sessions where status in ('lobby','live') limit 1"),
  ]);
  const roundList = rounds.rows.map(toRound);
  const s = session.rows[0];

  const snapshot: GameSnapshot = {
    version: Number(state.rows[0].version),
    eventName: state.rows[0].event_name,
    showLeaderboardToTeams: state.rows[0].show_leaderboard_to_teams,
    session: null,
    question: null,
    teams: [],
    rounds: roundList,
  };
  if (!s) return snapshot;

  snapshot.session = {
    id: s.id, name: s.name, status: s.status,
    round: roundList.find((r) => r.id === s.current_round_id) ?? null,
  };

  const [question, teams] = await Promise.all([
    pool.query("select id, number, status from questions where session_id = $1 order by created_at desc limit 1", [s.id]),
    pool.query(
      `select t.id, t.name, t.color, t.sound,
              st.last_seen > now() - make_interval(secs => $2) as online,
              coalesce((select sum(points) from score_events e where e.session_id = $1 and e.team_id = t.id), 0)::int as score
         from session_teams st join teams t on t.id = st.team_id
        where st.session_id = $1
        order by score desc, st.joined_at`,
      [s.id, ONLINE_WINDOW_SECONDS],
    ),
  ]);
  snapshot.teams = teams.rows;

  const q = question.rows[0];
  if (q) {
    const buzzes = await pool.query<BuzzRow>(
      `select id, team_id, result,
              (extract(epoch from buzzed_at - min(buzzed_at) over ()) * 1000)::int as gap_ms
         from buzzes where question_id = $1 order by buzzed_at, id`,
      [q.id],
    );
    const list: Buzz[] = buzzes.rows.map((b) => ({ id: b.id, teamId: b.team_id, gapMs: b.gap_ms, result: b.result }));
    snapshot.question = {
      id: q.id, number: q.number, status: q.status, buzzes: list,
      answeringBuzzId: answeringBuzz(buzzes.rows, q.status)?.id ?? null,
    };
  }
  return snapshot;
}

// ---------- helpers used inside transactions ----------

async function lockActiveSession(c: PoolClient) {
  const { rows } = await c.query(
    "select id, status, current_round_id from sessions where status in ('lobby','live') limit 1 for update",
  );
  if (!rows[0]) throw new HttpError(409, "There is no active session. Start one from the admin dashboard.");
  return rows[0] as { id: string; status: "lobby" | "live"; current_round_id: string | null };
}

async function lockCurrentQuestion(c: PoolClient, sessionId: string) {
  const { rows } = await c.query(
    "select id, round_id, number, status from questions where session_id = $1 order by created_at desc limit 1 for update",
    [sessionId],
  );
  return rows[0] as { id: string; round_id: string | null; number: number; status: QuestionStatus } | undefined;
}

async function requireLiveQuestion(c: PoolClient) {
  const session = await lockActiveSession(c);
  if (session.status !== "live") throw new HttpError(409, "The session hasn't gone live yet.");
  const q = await lockCurrentQuestion(c, session.id);
  if (!q) throw new HttpError(409, "No question yet. Press Next question to start.");
  return { session, q };
}

// ---------- session lifecycle (admin / staff) ----------

export async function createSession(name: string) {
  return tx(async (c) => {
    const first = await c.query("select id from rounds order by position, created_at limit 1");
    try {
      const { rows } = await c.query(
        "insert into sessions (name, current_round_id) values ($1, $2) returning id",
        [name, first.rows[0]?.id ?? null],
      );
      return rows[0].id as string;
    } catch (err) {
      if ((err as { code?: string }).code === UNIQUE_VIOLATION)
        throw new HttpError(409, "Another session is already open. End it before starting a new one.");
      throw err;
    }
  });
}

export async function goLive() {
  return tx(async (c) => {
    const s = await lockActiveSession(c);
    if (s.status === "live") return;
    await c.query("update sessions set status = 'live', started_at = coalesce(started_at, now()) where id = $1", [s.id]);
  });
}

export async function endSession() {
  return tx(async (c) => {
    const s = await lockActiveSession(c);
    await c.query("update questions set status = 'closed' where session_id = $1 and status <> 'closed'", [s.id]);
    await c.query("update sessions set status = 'ended', ended_at = now() where id = $1", [s.id]);
  });
}

/** Reopens an ended session (for when it was ended by mistake). */
export async function resumeSession(id: string) {
  return tx(async (c) => {
    try {
      const { rowCount } = await c.query(
        "update sessions set status = 'live', ended_at = null where id = $1 and status = 'ended'",
        [id],
      );
      if (!rowCount) throw new HttpError(404, "That session isn't ended.");
    } catch (err) {
      if ((err as { code?: string }).code === UNIQUE_VIOLATION)
        throw new HttpError(409, "Another session is already open. End it first.");
      throw err;
    }
  });
}

export async function setRound(roundId: string) {
  return tx(async (c) => {
    const s = await lockActiveSession(c);
    const r = await c.query("select 1 from rounds where id = $1", [roundId]);
    if (!r.rowCount) throw new HttpError(404, "That round no longer exists.");
    await c.query("update sessions set current_round_id = $2 where id = $1", [s.id, roundId]);
    // Close the previous round's question so the next one starts numbering in the new round.
    await c.query("update questions set status = 'closed' where session_id = $1 and status <> 'closed'", [s.id]);
  });
}

// ---------- question flow (host) ----------

export async function nextQuestion(openBuzzers: boolean) {
  return tx(async (c) => {
    const s = await lockActiveSession(c);
    if (s.status !== "live") throw new HttpError(409, "Go live before starting questions.");
    if (!s.current_round_id) throw new HttpError(409, "Pick a round first.");
    await c.query("update questions set status = 'closed' where session_id = $1 and status <> 'closed'", [s.id]);
    const { rows } = await c.query(
      "select coalesce(max(number), 0) + 1 as n from questions where session_id = $1 and round_id = $2",
      [s.id, s.current_round_id],
    );
    await c.query(
      `insert into questions (session_id, round_id, number, status, opened_at)
       values ($1, $2, $3, $4, case when $4 = 'open' then now() end)`,
      [s.id, s.current_round_id, rows[0].n, openBuzzers ? "open" : "locked"],
    );
  });
}

export async function setQuestionStatus(status: QuestionStatus) {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c);
    await c.query(
      "update questions set status = $2, opened_at = case when $2 = 'open' then coalesce(opened_at, now()) else opened_at end where id = $1",
      [q.id, status],
    );
  });
}

/** Clears every buzz on the current question and reopens it. Optionally removes points scored on it. */
export async function resetQuestion(undoPoints: boolean) {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c);
    if (undoPoints) await c.query("delete from score_events where question_id = $1 and kind <> 'adjust'", [q.id]);
    await c.query("delete from buzzes where question_id = $1", [q.id]);
    await c.query("update questions set status = 'open', opened_at = now() where id = $1", [q.id]);
  });
}

// ---------- scoring (scorer) ----------

export async function markAnswer(buzzId: string, result: "correct" | "wrong") {
  return tx(async (c) => {
    const { session, q } = await requireLiveQuestion(c);
    const buzzes = await c.query<BuzzRow>(
      "select id, team_id, result, 0 as gap_ms from buzzes where question_id = $1 order by buzzed_at, id",
      [q.id],
    );
    const current = answeringBuzz(buzzes.rows, q.status);
    // Stale screen or a double tap: the answer was already scored or the queue moved on.
    if (!current || current.id !== buzzId) throw new HttpError(409, "That answer was already scored. The screen will refresh.");

    const isSteal = buzzes.rows.some((b) => b.result === "wrong");
    const round = q.round_id
      ? (await c.query<RoundRow>("select * from rounds where id = $1", [q.round_id])).rows[0]
      : undefined;
    const points = !round ? 0
      : result === "correct" ? (isSteal ? round.steal_points : round.correct_points)
      : (isSteal ? round.steal_wrong_points : round.wrong_points);
    const kind = `${isSteal ? "steal_" : ""}${result}`;

    await c.query("update buzzes set result = $2 where id = $1", [buzzId, result]);
    await c.query(
      `insert into score_events (session_id, team_id, round_id, question_id, buzz_id, kind, points)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [session.id, current.team_id, q.round_id, q.id, buzzId, kind, points],
    );

    if (result === "correct") {
      await c.query("update questions set status = 'closed' where id = $1", [q.id]);
      return;
    }
    // Everyone in the session has buzzed and nobody is left to answer: nothing more can happen.
    const remaining = buzzes.rows.filter((b) => b.result === null && b.id !== buzzId).length;
    const { rows } = await c.query(
      `select (select count(*) from session_teams where session_id = $1)::int as teams,
              (select count(*) from buzzes where question_id = $2)::int as buzzed`,
      [session.id, q.id],
    );
    if (remaining === 0 && rows[0].buzzed >= rows[0].teams) {
      await c.query("update questions set status = 'closed' where id = $1", [q.id]);
    }
  });
}

/** Reverts the most recent correct/wrong call on the current question. */
export async function undoLastMark() {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c);
    const { rows } = await c.query(
      `select id, buzz_id from score_events
        where question_id = $1 and buzz_id is not null and kind <> 'adjust'
        order by created_at desc limit 1`,
      [q.id],
    );
    if (!rows[0]) throw new HttpError(409, "Nothing to undo on this question.");
    await c.query("delete from score_events where id = $1", [rows[0].id]);
    await c.query("update buzzes set result = null where id = $1", [rows[0].buzz_id]);
    await c.query("update questions set status = 'open' where id = $1 and status = 'closed'", [q.id]);
  });
}

export async function adjustScore(sessionId: string, teamId: string, points: number, note: string) {
  return tx(async (c) => {
    const { rows } = await c.query("select current_round_id from sessions where id = $1", [sessionId]);
    if (!rows[0]) throw new HttpError(404, "Session not found.");
    await c.query(
      `insert into score_events (session_id, team_id, round_id, kind, points, note)
       values ($1, $2, $3, 'adjust', $4, $5)`,
      [sessionId, teamId, rows[0].current_round_id, points, note],
    );
  });
}

// ---------- team actions ----------

export async function joinSession(teamId: string) {
  return tx(async (c) => {
    const s = await lockActiveSession(c);
    await c.query(
      `insert into session_teams (session_id, team_id) values ($1, $2)
       on conflict (session_id, team_id) do update set last_seen = now()`,
      [s.id, teamId],
    );
  });
}

export type BuzzOutcome =
  | { ok: true; position: number }
  | { ok: false; reason: "locked" | "stale" | "already" | "not-live" };

/**
 * Records a buzz. `questionId` is the question the team's screen showed, so a buzz sent
 * just before the host moved on can't land on the next question.
 */
export async function buzz(teamId: string, questionId: string): Promise<BuzzOutcome> {
  const pool = db();
  const { rows: active } = await pool.query(
    `select s.id as session_id, s.status,
            (select id from questions where session_id = s.id order by created_at desc limit 1) as question_id
       from sessions s where s.status in ('lobby','live') limit 1`,
  );
  const s = active[0];
  if (!s || s.status !== "live") return { ok: false, reason: "not-live" };
  if (s.question_id !== questionId) return { ok: false, reason: "stale" };

  // Teams that never pressed Join still get in: buzzing implies they're playing.
  await pool.query(
    `insert into session_teams (session_id, team_id) values ($1, $2)
     on conflict (session_id, team_id) do update set last_seen = now()`,
    [s.session_id, teamId],
  );

  const inserted = await pool.query(
    `insert into buzzes (question_id, team_id)
     select $1, $2 where exists (select 1 from questions where id = $1 and status = 'open')
     on conflict (question_id, team_id) do nothing
     returning id`,
    [questionId, teamId],
  );
  if (!inserted.rowCount) {
    const existing = await pool.query("select 1 from buzzes where question_id = $1 and team_id = $2", [questionId, teamId]);
    return { ok: false, reason: existing.rowCount ? "already" : "locked" };
  }
  const { rows } = await pool.query(
    `update app_state set version = version + 1 where id = 1
     returning (select count(*) from buzzes where question_id = $1 and buzzed_at <= (select buzzed_at from buzzes where id = $2))::int as position`,
    [questionId, inserted.rows[0].id],
  );
  return { ok: true, position: rows[0].position };
}

export async function setTeamSound(teamId: string, sound: string) {
  await tx((c) => c.query("update teams set sound = $2 where id = $1", [teamId, sound]));
}

/** Marks a team's device as present. Bumps the version only when the team was offline. */
export async function heartbeat(teamId: string) {
  const { rows } = await db().query(
    `with prev as (
       select st.session_id, st.last_seen as previous
         from session_teams st join sessions s on s.id = st.session_id
        where s.status in ('lobby','live') and st.team_id = $1
     )
     update session_teams st set last_seen = now()
       from prev where st.session_id = prev.session_id and st.team_id = $1
     returning prev.previous`,
    [teamId],
  );
  const previous = rows[0]?.previous as Date | undefined;
  if (previous && Date.now() - previous.getTime() > ONLINE_WINDOW_SECONDS * 1000) {
    await db().query("update app_state set version = version + 1 where id = 1");
  }
}
