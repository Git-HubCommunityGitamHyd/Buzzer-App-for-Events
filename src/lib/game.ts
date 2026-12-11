// Game engine: builds the live snapshot and applies every event / host / scorer / team action.
// All writes go through tx() and lock the event or question row, so double taps and races
// between the host, the scorer and buzzing teams resolve to one consistent result.
import "server-only";
import type { PoolClient } from "pg";
import { db, HttpError, isUniqueViolation, tx } from "./db";
import type { Buzz, Finale, GameSnapshot, PreparedQuestion, QuestionStatus, Round, StageView } from "./types";

/** A team counts as online if one of its devices checked in within this window. */
export const ONLINE_WINDOW_SECONDS = 25;
/** How long after an event ends the stage keeps showing its podium. */
export const FINALE_HOURS = 6;

export type RoundRow = {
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

/** Points for a call. A steal is any answer after an earlier wrong answer on the same question. */
function pointsFor(round: RoundRow | undefined, result: "correct" | "wrong", isSteal: boolean) {
  if (!round) return 0;
  if (result === "correct") return isSteal ? round.steal_points : round.correct_points;
  return isSteal ? round.steal_wrong_points : round.wrong_points;
}

/** Applies event membership and the leaderboard setting before sending a team snapshot. */
export function teamView(snap: GameSnapshot, eventId: string | undefined, teamId: string | undefined): GameSnapshot {
  const team = snap.teams.find((t) => t.id === teamId);
  if (!snap.event || snap.event.id !== eventId || !team) {
    return { ...snap, event: null, question: null, teams: [], rounds: [], staff: null };
  }
  const teamStanding = { rank: snap.teams.filter((t) => t.score > team.score).length + 1, total: snap.teams.length };
  if (snap.event.showLeaderboard) return { ...snap, staff: null, teamStanding };
  return {
    ...snap, staff: null, teamStanding, teams: [team],
    question: snap.question && {
      ...snap.question,
      buzzes: snap.question.buzzes.map((buzz) => buzz.teamId === team.id ? buzz : { ...buzz, points: null }),
    },
  };
}

export function buildSnapshot(): Promise<{ team: GameSnapshot; staff: GameSnapshot }> {
  return tx(readSnapshot, { readOnly: true });
}

async function readSnapshot(c: PoolClient) {
  const state = await c.query("select version, org_name from app_state where id = 1");
  const active = await c.query(
    `select id, name, tagline, theme, stage_view, status, show_leaderboard, current_round_id
       from events where status in ('open','live') limit 1`,
  );
  const base: GameSnapshot = {
    version: Number(state.rows[0].version),
    orgName: state.rows[0].org_name,
    event: null,
    question: null,
    teams: [],
    rounds: [],
    staff: null,
  };
  const e = active.rows[0];
  if (!e) return { team: base, staff: { ...base, staff: { prompt: null, promptCount: 0, lastCallId: null, hasScoring: false, finale: await recentFinale(c) } } };

  const rounds = await c.query<RoundRow>("select * from rounds where event_id = $1 order by position, created_at", [e.id]);
  const teams = await c.query(
    `select t.id, t.name, t.color, t.sound,
            t.first_seen is not null as "checkedIn",
            coalesce(t.last_seen > now() - make_interval(secs => $2), false) as online,
            coalesce((select sum(points) from score_events s where s.team_id = t.id), 0)::int as score
       from teams t where t.event_id = $1
      order by score desc, t.created_at`,
    [e.id, ONLINE_WINDOW_SECONDS],
  );
  const question = await c.query(
    "select id, round_id, number, status, revealed, extract(epoch from opened_at)::text as attempt from questions where event_id = $1 order by created_at desc limit 1",
    [e.id],
  );
  const roundList = rounds.rows.map(toRound);
  const snapshot: GameSnapshot = {
    ...base,
    event: {
      id: e.id, name: e.name, status: e.status, showLeaderboard: e.show_leaderboard,
      tagline: e.tagline, theme: e.theme, stageView: e.stage_view,
      round: roundList.find((r) => r.id === e.current_round_id) ?? null,
    },
    teams: teams.rows,
    rounds: roundList,
  };

  const latest = question.rows[0];
  const q = e.current_round_id && latest?.round_id === e.current_round_id ? latest : undefined;
  const call = q ? await lastCall(c, q.id) : undefined;
  if (q) {
    const buzzes = await c.query<BuzzRow & { points: number | null }>(
      `select id, team_id, result,
              (select s.points from score_events s where s.question_id = b.question_id and s.buzz_id = b.id
                order by s.created_at desc limit 1) as points,
              (extract(epoch from buzzed_at - min(buzzed_at) over ()) * 1000)::int as gap_ms
         from buzzes b where question_id = $1 order by buzzed_at, id`,
      [q.id],
    );
    const list: Buzz[] = buzzes.rows.map((b) => ({ id: b.id, teamId: b.team_id, gapMs: b.gap_ms, result: b.result, points: b.points }));
    snapshot.question = {
      id: q.id, number: q.number, status: q.status, attempt: q.attempt, buzzes: list, revealed: q.revealed,
      answeringBuzzId: answeringBuzz(buzzes.rows, q.status)?.id ?? null,
    };
  }

  // Match the prepared prompt to the question currently displayed.
  const roundId = e.current_round_id as string | null;
  let prompt: PreparedQuestion | null = null;
  let promptCount = 0;
  if (roundId) {
    const number = q?.number;
    const { rows } = await c.query(
      `select (select count(*) from prompts where round_id = $1)::int as n,
              (select json_build_object('text', text, 'answer', answer, 'options', options, 'image', image_id) from prompts
                where round_id = $1 order by position offset $2 limit 1) as prompt`,
      [roundId, Math.max(0, (number ?? 1) - 1)],
    );
    promptCount = rows[0].n;
    prompt = number ? rows[0].prompt : null;
  }

  return {
    team: { ...snapshot, staff: null },
    staff: { ...snapshot, staff: {
      prompt, promptCount, lastCallId: call?.buzz_id ? call.id : null, hasScoring: !!call, finale: null,
    } },
  };
}

/** The most recently ended event, if it ended within FINALE_HOURS, with its final standings. */
async function recentFinale(c: PoolClient): Promise<Finale | null> {
  const { rows: [e] } = await c.query(
    `select id, name, tagline, theme from events
      where status = 'ended' and ended_at > now() - make_interval(hours => $1)
      order by ended_at desc limit 1`,
    [FINALE_HOURS],
  );
  if (!e) return null;
  const { rows: teams } = await c.query(
    `select t.id, t.name, t.color, t.members,
            coalesce((select sum(points) from score_events s where s.team_id = t.id), 0)::int as score
       from teams t where t.event_id = $1
      order by score desc, t.created_at`,
    [e.id],
  );
  return { id: e.id, name: e.name, tagline: e.tagline, theme: e.theme, teams };
}

// ---------- helpers used inside transactions ----------

type ActiveEvent = { id: string; status: "open" | "live"; current_round_id: string | null };

async function lockActiveEvent(c: PoolClient, eventId?: string): Promise<ActiveEvent> {
  const { rows } = await c.query(
    "select id, status, current_round_id from events where status in ('open','live') and ($1::uuid is null or id = $1) limit 1 for update",
    [eventId ?? null],
  );
  if (!rows[0]) throw new HttpError(409, "No event is open. Open one from the admin dashboard.");
  return rows[0];
}

async function lockCurrentQuestion(c: PoolClient, eventId: string) {
  const { rows } = await c.query(
    "select id, round_id, number, status, extract(epoch from opened_at)::text as attempt from questions where event_id = $1 order by created_at desc limit 1 for update",
    [eventId],
  );
  return rows[0] as { id: string; round_id: string | null; number: number; status: QuestionStatus; attempt: string | null } | undefined;
}

async function requireLiveQuestion(c: PoolClient, questionId?: string) {
  const event = await lockActiveEvent(c);
  if (event.status !== "live") throw new HttpError(409, "The event hasn't gone live yet.");
  const q = await lockCurrentQuestion(c, event.id);
  if (!q || !event.current_round_id || q.round_id !== event.current_round_id) {
    throw new HttpError(409, "No question in this round yet. Press Next question to start.");
  }
  if (questionId && q.id !== questionId) throw new HttpError(409, "The question has changed. Try again.");
  return { event, q };
}

async function lastCall(c: PoolClient, questionId: string) {
  const { rows } = await c.query<{ id: string; buzz_id: string | null; kind: string }>(
    `select id, buzz_id, kind from score_events
      where question_id = $1 and kind <> 'adjust'
      order by (buzz_id is not null) desc, created_at desc, id desc limit 1`,
    [questionId],
  );
  return rows[0];
}

function requireAttempt(q: { attempt: string | null }, attempt: string | null) {
  if (q.attempt !== attempt) throw new HttpError(409, "The buzzers have already changed. Try again.");
}

function activeConflict(err: unknown): never {
  if (isUniqueViolation(err)) throw new HttpError(409, "Another event is already open. End it first.");
  throw err;
}

// ---------- event lifecycle ----------

/** draft -> open: teams can sign in and the host lobby fills up. Admin only. */
export async function openEvent(eventId: string) {
  return tx(async (c) => {
    const { rows } = await c.query("select status from events where id = $1 for update", [eventId]);
    if (!rows[0]) throw new HttpError(404, "Event not found.");
    if (rows[0].status !== "draft") throw new HttpError(409, "Only a draft event can be opened.");
    const teams = await c.query("select 1 from teams where event_id = $1 limit 1", [eventId]);
    if (!teams.rowCount) throw new HttpError(409, "Add at least one team before opening the event.");
    await c.query(
      `update events set status = 'open',
              current_round_id = coalesce(current_round_id, (select id from rounds where event_id = $1 order by position, created_at limit 1))
        where id = $1`,
      [eventId],
    ).catch(activeConflict);
  });
}

/** open -> draft, for when an event was opened too early. Signed-in teams just see "not open". */
export async function closeToDraft(eventId: string) {
  return tx(async (c) => {
    const { rowCount } = await c.query("update events set status = 'draft' where id = $1 and status = 'open'", [eventId]);
    if (!rowCount) throw new HttpError(409, "Only an open event that hasn't gone live can go back to draft.");
  });
}

export async function goLive(eventId: string) {
  return tx(async (c) => {
    const e = await lockActiveEvent(c, eventId);
    if (e.status === "live") return;
    if (!e.current_round_id) throw new HttpError(409, "Add a round before going live.");
    await c.query("update events set status = 'live', started_at = coalesce(started_at, now()) where id = $1", [e.id]);
  });
}

export async function endEvent(eventId: string) {
  return tx(async (c) => {
    const e = await lockActiveEvent(c, eventId);
    if (e.status !== "live") throw new HttpError(409, "Only a live event can be ended.");
    await c.query("update questions set status = 'closed' where event_id = $1 and status <> 'closed'", [e.id]);
    await c.query("update events set status = 'ended', ended_at = now() where id = $1", [e.id]);
  });
}

/** ended -> live, for an event ended by mistake. Admin only. */
export async function resumeEvent(eventId: string) {
  return tx(async (c) => {
    const { rows } = await c.query("select status, current_round_id from events where id = $1 for update", [eventId]);
    if (rows[0]?.status !== "ended") throw new HttpError(409, "That event isn't ended.");
    if (!rows[0].current_round_id) throw new HttpError(409, "Add a round before resuming the event.");
    const teams = await c.query("select 1 from teams where event_id = $1 limit 1", [eventId]);
    if (!teams.rowCount) throw new HttpError(409, "Add at least one team before resuming the event.");
    await c
      .query("update events set status = 'live', started_at = coalesce(started_at, now()), ended_at = null where id = $1", [eventId])
      .catch(activeConflict);
  });
}

export async function setRound(eventId: string, fromRoundId: string | null, questionId: string | null, roundId: string) {
  return tx(async (c) => {
    const e = await lockActiveEvent(c, eventId);
    const r = await c.query("select 1 from rounds where id = $1 and event_id = $2", [roundId, e.id]);
    if (!r.rowCount) throw new HttpError(404, "That round isn't part of this event.");
    if (e.current_round_id !== fromRoundId) throw new HttpError(409, "The round has changed. Try again.");
    const q = await lockCurrentQuestion(c, e.id);
    if ((q && q.round_id === fromRoundId ? q.id : null) !== questionId) {
      throw new HttpError(409, "The question has changed. Try again.");
    }
    if (roundId === e.current_round_id) return;
    await c.query("update events set current_round_id = $2, stage_view = 'live' where id = $1", [e.id, roundId]);
    // Close the previous round's question so numbering restarts cleanly in the new round.
    await c.query("update questions set status = 'closed' where event_id = $1 and status <> 'closed'", [e.id]);
  });
}

// ---------- question flow (host) ----------

export async function nextQuestion(eventId: string, roundId: string, questionId: string | null, attempt: string | null, openBuzzers: boolean) {
  return tx(async (c) => {
    const e = await lockActiveEvent(c, eventId);
    if (e.status !== "live") throw new HttpError(409, "Go live before starting questions.");
    if (e.current_round_id !== roundId) throw new HttpError(409, "The round has changed. Try again.");
    const q = await lockCurrentQuestion(c, e.id);
    const current = q?.round_id === roundId ? q : null;
    if ((current?.id ?? null) !== questionId) {
      throw new HttpError(409, "The question has changed. Try again.");
    }
    requireAttempt(current ?? { attempt: null }, attempt);
    await c.query("update questions set status = 'closed' where event_id = $1 and status <> 'closed'", [e.id]);
    // A new question always puts the stage back on the game.
    await c.query("update events set stage_view = 'live' where id = $1", [e.id]);
    const { rows } = await c.query(
      "select coalesce(max(number), 0) + 1 as n from questions where event_id = $1 and round_id = $2",
      [e.id, e.current_round_id],
    );
    await c.query(
      `insert into questions (event_id, round_id, number, status, opened_at)
       values ($1, $2, $3, $4, case when $4 = 'open' then clock_timestamp() end)`,
      [e.id, e.current_round_id, rows[0].n, openBuzzers ? "open" : "locked"],
    );
  });
}

export async function setQuestionStatus(status: QuestionStatus, questionId: string, attempt: string | null) {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c, questionId);
    requireAttempt(q, attempt);
    if (q.status === "closed" && status !== "closed") {
      throw new HttpError(409, "This question is closed. Undo, reset, or start the next question.");
    }
    await c.query(
      `update questions set status = $2,
          opened_at = case when $2 = 'open' and status <> 'open' then clock_timestamp() else opened_at end
        where id = $1`,
      [q.id, status],
    );
  });
}

/** Clears every buzz on the current question and reopens it. Optionally removes points scored on it. */
export async function resetQuestion(undoPoints: boolean, questionId: string, attempt: string | null, lastCallId: string | null) {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c, questionId);
    requireAttempt(q, attempt);
    const call = await lastCall(c, q.id);
    if ((call?.buzz_id ? call.id : null) !== lastCallId) {
      throw new HttpError(409, "The last call has changed. Try again.");
    }
    if (undoPoints) await c.query("delete from score_events where question_id = $1 and kind <> 'adjust'", [q.id]);
    await c.query("delete from buzzes where question_id = $1", [q.id]);
    await c.query("update questions set status = 'open', opened_at = clock_timestamp(), revealed = false where id = $1", [q.id]);
  });
}

/** Shows or hides the answer of the current question on the stage. */
export async function revealAnswer(questionId: string, attempt: string | null, revealed: boolean) {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c, questionId);
    requireAttempt(q, attempt);
    await c.query("update questions set revealed = $2 where id = $1", [q.id, revealed]);
  });
}

/** Puts an overview slide (rounds, leaderboard) on the stage, or goes back to the game. */
export async function setStageView(eventId: string, view: StageView) {
  return tx(async (c) => {
    const e = await lockActiveEvent(c, eventId);
    if (e.status !== "live") throw new HttpError(409, "Go live before changing the stage.");
    await c.query("update events set stage_view = $2 where id = $1", [e.id, view]);
  });
}

// ---------- scoring (scorer) ----------

export async function markAnswer(buzzId: string, attempt: string | null, result: "correct" | "wrong") {
  return tx(async (c) => {
    const { event, q } = await requireLiveQuestion(c);
    requireAttempt(q, attempt);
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
    const points = pointsFor(round, result, isSteal);
    const kind = `${isSteal ? "steal_" : ""}${result}`;

    await c.query("update buzzes set result = $2 where id = $1", [buzzId, result]);
    await c.query(
      `insert into score_events (event_id, team_id, round_id, question_id, buzz_id, kind, points)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [event.id, current.team_id, q.round_id, q.id, buzzId, kind, points],
    );

    if (result === "correct") {
      await c.query("update questions set status = 'closed', revealed = true where id = $1", [q.id]);
      return { points };
    }
    // Every team that has signed in has buzzed and nobody is left to answer: close it.
    const remaining = buzzes.rows.filter((b) => b.result === null && b.id !== buzzId).length;
    const { rows } = await c.query(
      `select (select count(*) from teams where event_id = $1 and first_seen is not null)::int as teams,
              (select count(*) from buzzes where question_id = $2)::int as buzzed`,
      [event.id, q.id],
    );
    if (remaining === 0 && rows[0].buzzed >= rows[0].teams) {
      await c.query("update questions set status = 'closed' where id = $1", [q.id]);
    }
    return { points };
  });
}

/** Reverts the most recent correct/wrong call on the current question. */
export async function undoLastMark(questionId: string, callId: string) {
  return tx(async (c) => {
    const { q } = await requireLiveQuestion(c, questionId);
    const call = await lastCall(c, q.id);
    if (!call?.buzz_id || call.id !== callId) throw new HttpError(409, "The last call has changed. Try again.");
    await c.query("delete from score_events where id = $1", [call.id]);
    await c.query("update buzzes set result = null where id = $1", [call.buzz_id]);
    await c.query(
      `update questions set status = case when status = 'closed' then 'open' else status end,
          revealed = revealed and not $2, opened_at = clock_timestamp() where id = $1`,
      [q.id, ["correct", "steal_correct"].includes(call.kind)],
    );
  });
}

/**
 * Manual bonus or penalty. Staff can adjust the event in progress; admins can also fix
 * the final scores of a draft or ended event.
 */
export async function adjustScore(eventId: string, roundId: string | null, teamId: string, points: number, note: string, anyEvent: boolean) {
  return tx(async (c) => {
    const { rows } = await c.query(
      "select current_round_id, status from events where id = $1 for update",
      [eventId],
    );
    const team = await c.query("select 1 from teams where id = $1 and event_id = $2", [teamId, eventId]);
    if (!rows[0] || !team.rowCount) throw new HttpError(404, "That team isn't part of this event.");
    if (!anyEvent && !["open", "live"].includes(rows[0].status)) throw new HttpError(403, "Only admins can change scores of an event that isn't running.");
    if (rows[0].current_round_id !== roundId) throw new HttpError(409, "The round has changed. Try again.");
    await c.query(
      `insert into score_events (event_id, team_id, round_id, kind, points, note)
       values ($1, $2, $3, 'adjust', $4, $5)`,
      [eventId, teamId, rows[0].current_round_id, points, note],
    );
  });
}

// ---------- team actions ----------

/** Only the authenticated team's own result is available after its event ends. */
export async function teamFinalStanding(teamId: string) {
  const { rows } = await db().query<{ score: number; rank: number; total: number }>(
    `select score, rank, total from (
       select t.id, coalesce(sum(s.points), 0)::int as score,
              rank() over (order by coalesce(sum(s.points), 0) desc)::int as rank,
              count(*) over ()::int as total
         from teams own join events e on e.id = own.event_id and e.status = 'ended'
         join teams t on t.event_id = e.id left join score_events s on s.team_id = t.id
        where own.id = $1 group by t.id
     ) standings where id = $1`,
    [teamId],
  );
  return rows[0] ?? null;
}

export type BuzzOutcome =
  | { ok: true; position: number }
  | { ok: false; reason: "locked" | "stale" | "already" | "not-live" };

/**
 * Records a buzz. `questionId` is the question the team's screen showed, so a buzz sent
 * just before the host moved on can't land on the next question.
 */
export async function buzz(teamId: string, questionId: string, attempt: string | null): Promise<BuzzOutcome> {
  return tx(async (c) => {
    const { rows: [e] } = await c.query<ActiveEvent>(
      `select e.id, e.status, e.current_round_id from teams t join events e on e.id = t.event_id
        where t.id = $1 and e.status = 'live' for update of e`,
      [teamId],
    );
    if (!e || e.status !== "live") return { ok: false, reason: "not-live" };
    const q = await lockCurrentQuestion(c, e.id);
    if (q?.id !== questionId || q.attempt !== attempt || !e.current_round_id || q.round_id !== e.current_round_id) {
      return { ok: false, reason: "stale" };
    }
    const existing = await c.query("select 1 from buzzes where question_id = $1 and team_id = $2", [questionId, teamId]);
    if (existing.rowCount) return { ok: false, reason: "already" };
    if (q.status !== "open") return { ok: false, reason: "locked" };

    const inserted = await c.query("insert into buzzes (question_id, team_id) values ($1, $2) returning id", [questionId, teamId]);
    await c.query("update teams set first_seen = coalesce(first_seen, clock_timestamp()), last_seen = clock_timestamp() where id = $1", [teamId]);
    // Use the same database ordering as the queue, including microseconds and ties.
    const { rows } = await c.query(
      `select count(*)::int as position from buzzes b join buzzes own on own.id = $2
        where b.question_id = $1 and (b.buzzed_at, b.id) <= (own.buzzed_at, own.id)`,
      [questionId, inserted.rows[0].id],
    );
    return { ok: true, position: rows[0].position };
  }, { shouldBump: (outcome) => outcome.ok });
}

export async function setTeamSound(teamId: string, sound: string) {
  await tx(async (c) => {
    const { rowCount } = await c.query(
      `select e.id from teams t join events e on e.id = t.event_id
        where t.id = $1 and e.status in ('open','live') for update of e`,
      [teamId],
    );
    if (!rowCount) throw new HttpError(409, "Your event isn't open.");
    const changed = await c.query("update teams set sound = $2 where id = $1", [teamId, sound]);
    if (!changed.rowCount) throw new HttpError(401, "Please sign in again.");
  });
}

/**
 * Marks a team's device as present while its event is running. Bumps the version only when
 * the team was offline, so the online dots update.
 */
export async function heartbeat(teamId: string) {
  await db().query(
    `with prev as (select last_seen from teams where id = $1),
          seen as (
            update teams set last_seen = greatest(last_seen, clock_timestamp()),
                             first_seen = coalesce(first_seen, clock_timestamp())
             where id = $1 and event_id in (select id from events where status in ('open','live'))
            returning (select last_seen from prev) as previous
          )
      update app_state set version = version + 1 where id = 1 and exists (
        select 1 from seen where previous is null or previous <= now() - make_interval(secs => $2)
      )`,
    [teamId, ONLINE_WINDOW_SECONDS],
  );
}
