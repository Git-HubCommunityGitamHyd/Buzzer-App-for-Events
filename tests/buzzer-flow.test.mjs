// End-to-end event flow against a running server (npm run dev, then npm test).
// Creates its own events, teams and rounds, and deletes them afterwards. It refuses to run
// while another event is open, so it can never touch a real game in progress.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const ADMIN = process.env.ADMIN_PASSWORD;
const STAFF = process.env.STAFF_PASSWORD;
const tag = `t${Date.now().toString(36)}`;
const PASSWORD = "pass1234";
const POINTS = { correctPoints: 10, wrongPoints: -5, stealPoints: 4, stealWrongPoints: -1 };
const PROMPT = {
  text: `${tag}: what does HTTP stand for?`,
  answer: `${tag}-secret-answer`,
  options: ["Hyper Tool Protocol", `${tag}-secret-answer`, "High Transfer Port"],
  image: null,
};
/** A PNG signature plus unique bytes: enough for the server's type check. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(tag)]);

/** Tiny client that keeps the login cookie like a browser would. */
function client() {
  let cookie = "";
  /** `type` sends `body` as raw bytes or a stream instead of JSON. */
  return async function call(path, body, method, type) {
    const res = await fetch(BASE + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { ...(body === undefined ? {} : { "Content-Type": type ?? "application/json" }), ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : type ? body : JSON.stringify(body),
      ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, headers: res.headers, data: await res.json().catch(() => ({})) };
  };
}

const admin = client();
const teams = [];
let eventId;
let laterEventId;

const game = (body) => admin("/api/game", body);
const state = async () => (await admin("/api/state")).data;
const scoreOf = (s, i) => s.teams.find((t) => t.id === teams[i].id)?.score;
const statusPath = (id) => `/api/admin/events/${id}/status`;
const roundsPath = (id) => `/api/admin/events/${id}/rounds`;
const putPrompts = ({ id, promptRevision }, prompts) =>
  admin(`/api/admin/rounds/${id}/prompts`, { prompts, revision: promptRevision }, "PUT");

before(async () => {
  assert.ok(ADMIN, "ADMIN_PASSWORD must be set (it is read from .env.local)");
  assert.equal((await admin("/api/auth/staff", { password: ADMIN })).status, 200);
  const s = await state();
  if (s.event) throw new Error(`Event "${s.event.name}" is open. End it before running tests.`);

  eventId = (await admin("/api/admin/events", { name: `${tag} event` })).data.id;
  const { rounds } = (await admin(`/api/admin/events/${eventId}/rounds`)).data;
  assert.ok(rounds.length > 0, "new events start with default rounds");
  await admin(`/api/admin/rounds/${rounds[0].id}`, POINTS, "PATCH");
  assert.equal((await putPrompts(rounds[0], [PROMPT])).status, 200);

  const created = await admin(`/api/admin/events/${eventId}/teams`, {
    teams: [1, 2, 3].map((n) => ({ name: `Test ${n}`, username: `${tag}-${n}`, password: PASSWORD })),
  });
  assert.equal(created.status, 200);
  assert.equal((await admin(`/api/admin/events/${eventId}/status`, { to: "open" })).status, 200);

  for (const c of created.data.created) {
    const call = client();
    const res = await call("/api/auth/team", { username: c.username, password: c.password });
    assert.equal(res.status, 200);
    teams.push({ id: c.id, username: c.username, call });
  }
});

after(async () => {
  for (const id of [eventId, laterEventId].filter(Boolean)) {
    const path = `/api/admin/events/${id}`;
    const { data } = await admin(path);
    if (data.status === "live") await game({ action: "end", eventId: id });
    if (data.status === "open") await admin(statusPath(id), { to: "draft" });
    assert.equal((await admin(path, undefined, "DELETE")).status, 200);
  }
});

describe("event setup", () => {
  it("validates multiple-choice questions", async () => {
    const { rounds } = (await admin(`/api/admin/events/${eventId}/rounds`)).data;
    const put = (prompts) => putPrompts(rounds[1], prompts);
    assert.equal((await put([{ text: "Q", answer: "C", options: ["A", "B"] }])).status, 400, "answer must be an option");
    assert.equal((await put([{ text: "Q", answer: "A", options: ["A"] }])).status, 400, "needs two options");
    assert.equal((await put([{ text: "Q", answer: "A", options: ["A", "a"] }])).status, 400, "options must differ");
    assert.equal((await put([{ text: "Q", answer: "B", options: ["A", "B"] }, { text: "Open one", answer: "" }])).status, 200);
    const saved = (await admin(`/api/admin/events/${eventId}/rounds`)).data.rounds[1].prompts;
    assert.deepEqual(saved, [{ text: "Q", answer: "B", options: ["A", "B"], image: null }, { text: "Open one", answer: "", options: [], image: null }]);
  });

  it("allows up to eight options", async () => {
    const { rounds } = (await admin(`/api/admin/events/${eventId}/rounds`)).data;
    const options = (n) => Array.from({ length: n }, (_, i) => `Option ${i + 1}`);
    const put = (n) => putPrompts(rounds[2], [{ text: "Q", answer: "Option 1", options: options(n) }]);
    assert.equal((await put(8)).status, 200);
    assert.equal((await put(9)).status, 400);
  });

  it("keeps question pictures for staff and rejects anything but raster images", async () => {
    const upload = await admin("/api/admin/images", PNG, "POST", "image/png");
    assert.equal(upload.status, 200);
    const { id } = upload.data;
    assert.match(id, /^[0-9a-f]{64}$/);
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(PNG.subarray(0, 4));
        controller.enqueue(PNG.subarray(4));
        controller.close();
      },
    });
    const reupload = await admin("/api/admin/images", stream, "POST", "image/png");
    assert.equal(reupload.status, 200);
    assert.equal(reupload.data.id, id);
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    assert.equal((await admin("/api/admin/images", svg, "POST", "image/png")).status, 415, "checks the bytes, not the header");
    assert.equal((await teams[0].call("/api/admin/images", PNG, "POST", "image/png")).status, 403);

    const { rounds } = (await admin(`/api/admin/events/${eventId}/rounds`)).data;
    const put = (image) => putPrompts(rounds[2], [{ text: "What does this print?", answer: "6 5", image }]);
    assert.equal((await put("0".repeat(64))).status, 400, "unknown picture");
    assert.equal((await put(id)).status, 200);
    assert.equal((await admin(`/api/admin/events/${eventId}/rounds`)).data.rounds[2].prompts[0].image, id);

    const image = await admin(`/api/images/${id}`);
    assert.equal(image.status, 200);
    assert.match(image.headers.get("cache-control"), /\bno-store\b/);
    assert.equal((await teams[0].call(`/api/images/${id}`)).status, 403, "a picture can give the question away");
    const missing = await admin("/api/images/not-a-hash");
    assert.equal(missing.status, 404);
    assert.match(missing.headers.get("cache-control"), /\bno-store\b/);
  });

  it("applies deck rounds atomically and rejects a stale or reordered target", async () => {
    const path = `/api/admin/events/${eventId}/rounds`;
    const { rounds } = (await admin(path)).data;
    const changes = rounds.slice(0, 2).map((round, i) => ({
      id: round.id, revision: round.promptRevision, prompts: [{ text: `Imported ${i + 1}` }],
    }));
    const broken = [changes[0], { ...changes[1], prompts: [{ text: "Missing picture", image: "0".repeat(64) }] }];
    assert.equal((await admin(path, { rounds: broken }, "PUT")).status, 400);
    assert.deepEqual((await admin(path)).data.rounds[0].prompts, rounds[0].prompts);
    assert.equal((await admin(path, { rounds: [...changes].reverse() }, "PUT")).status, 409);
    assert.equal((await admin(path, { rounds: changes }, "PUT")).status, 200);
    const applied = (await admin(path)).data.rounds;
    assert.deepEqual(applied.slice(0, 2).map((round) => round.prompts[0].text), ["Imported 1", "Imported 2"]);
    assert.equal((await putPrompts(rounds[0], [{ text: "Stale edit" }])).status, 409);
    assert.equal((await admin(path, { rounds: changes }, "PUT")).status, 409, "the CLI must refresh its revisions");
    const restore = applied.slice(0, 2).map(({ id, promptRevision }, i) => ({ id, prompts: rounds[i].prompts, revision: promptRevision }));
    assert.equal((await admin(path, { rounds: restore }, "PUT")).status, 200);
  });

  it("saves a stage theme from the list only", async () => {
    const path = `/api/admin/events/${eventId}`;
    assert.equal((await admin(path, { theme: "not-a-theme" }, "PATCH")).status, 400);
    assert.equal((await admin(path, { theme: "brutal" }, "PATCH")).status, 200);
    assert.equal((await admin(path)).data.theme, "brutal");
    assert.equal((await state()).event.theme, "brutal");
  });

  it("generates logins for teams added without one", async () => {
    const draft = (await admin("/api/admin/events", { name: `${tag} later` })).data.id;
    laterEventId = draft;
    const res = await admin(`/api/admin/events/${draft}/teams`, { teams: [{ name: "Null Pointers!", members: ["Asha"] }] });
    assert.equal(res.status, 200);
    const [c] = res.data.created;
    assert.equal(c.username, "null-pointers");
    assert.match(c.password, /^[\w-]{12}$/);
  });

  it("generates an editable username for a short team name", async () => {
    const res = await admin(`/api/admin/events/${laterEventId}/teams`, { teams: [{ name: "AI" }] });
    assert.equal(res.status, 200);
    const [team] = res.data.created;
    assert.equal((await admin(`/api/admin/teams/${team.id}`, { username: team.username, name: "AI Team" }, "PATCH")).status, 200);
  });

  it("lets next year's event reuse a username without sharing the login", async () => {
    const res = await admin(`/api/admin/events/${laterEventId}/teams`, { teams: [{ name: "Old name", username: teams[0].username, password: "other1234" }] });
    assert.equal(res.status, 200);
    // Only the open event's teams can sign in, so the draft event's password doesn't work.
    assert.equal((await client()("/api/auth/team", { username: teams[0].username, password: "other1234" })).status, 401);
  });

  it("rejects a duplicate username within the same event", async () => {
    const res = await admin(`/api/admin/events/${eventId}/teams`, { teams: [{ name: "Copycat", username: teams[0].username }] });
    assert.equal(res.status, 409);
    assert.match(res.data.error, /username is taken/);
  });

  it("allows only one open event at a time", async () => {
    const res = await admin(`/api/admin/events/${laterEventId}/status`, { to: "open" });
    assert.equal(res.status, 409);
  });

  it("checks in teams that sign in without connecting a stream", async () => {
    assert.ok((await state()).teams.every((team) => team.checkedIn));
  });

  it("rejects ending an event that is still in check-in", async () => {
    assert.equal((await game({ action: "end", eventId })).status, 409);
    assert.equal((await state()).event.status, "open");
  });

  it("rejects stage changes during check-in", async () => {
    assert.equal((await game({ action: "stage", eventId, view: "board" })).status, 409);
    assert.equal((await state()).event.stageView, "live");
  });

  it("reports malformed resource IDs as client errors", async () => {
    assert.equal((await admin("/api/admin/events/not-a-uuid")).status, 400);
  });
});

describe("buzzer flow", () => {
  it("rejects buzzes before the event is live", async () => {
    const res = await teams[0].call("/api/team", { action: "buzz", questionId: crypto.randomUUID(), attempt: null });
    assert.deepEqual(res.data, { ok: false, reason: "not-live" });
  });

  it("advances only once when two hosts start the same next question", async () => {
    assert.equal((await game({ action: "live", eventId })).status, 200);
    const { event } = await state();
    const next = { action: "next", eventId, roundId: event.round.id, questionId: null, attempt: null };
    const calls = await Promise.all([game(next), game(next)]);
    assert.deepEqual(calls.map(({ status }) => status).sort(), [200, 409]);
    assert.equal((await state()).question.number, 1);
  });

  it("orders simultaneous buzzes and gives each team one slot", async () => {
    const q = (await state()).question;

    const results = await Promise.all(teams.map((t) => t.call("/api/team", { action: "buzz", questionId: q.id, attempt: q.attempt })));
    const positions = results.map((r) => r.data.position).sort();
    assert.deepEqual(positions, [1, 2, 3]);

    const again = await teams[0].call("/api/team", { action: "buzz", questionId: q.id, attempt: q.attempt });
    assert.deepEqual(again.data, { ok: false, reason: "already" });
  });

  it("shows the prepared question to staff and never to teams", async () => {
    const staffView = await state();
    assert.deepEqual(staffView.staff.prompt, PROMPT);
    const teamView = await teams[0].call("/api/state");
    assert.equal(teamView.data.staff, null);
    assert.ok(!JSON.stringify(teamView.data).includes(PROMPT.answer));
  });

  it("lets the host reveal the answer and put overview slides on the stage", async () => {
    const { question } = await state();
    assert.equal(question.revealed, false);
    assert.equal((await game({ action: "reveal", questionId: question.id, attempt: question.attempt, revealed: true })).status, 200);
    assert.equal((await state()).question.revealed, true);
    assert.equal((await teams[0].call("/api/game", { action: "reveal", questionId: question.id, attempt: question.attempt, revealed: false })).status, 403);
    const teamView = (await teams[0].call("/api/state")).data;
    assert.ok(!JSON.stringify(teamView).includes(PROMPT.answer), "revealing on stage doesn't send the answer to phones");
    assert.equal((await game({ action: "reveal", questionId: question.id, attempt: question.attempt, revealed: false })).status, 200);

    assert.equal((await game({ action: "stage", eventId, view: "board" })).status, 200);
    assert.equal((await state()).event.stageView, "board");
    assert.equal((await game({ action: "stage", eventId, view: "podium" })).status, 400);
    assert.equal((await game({ action: "stage", eventId, view: "live" })).status, 200);
  });

  it("scores the first answer, then steals with steal points", async () => {
    let s = await state();
    const [first, second] = s.question.buzzes;
    assert.equal(s.question.answeringBuzzId, first.id);
    const { attempt, id: questionId } = s.question;
    const reset = { action: "reset", questionId, attempt, lastCallId: null };
    const wrong = { action: "mark", buzzId: first.id, attempt, result: "wrong" };
    assert.deepEqual((await game(wrong)).data, { points: POINTS.wrongPoints });
    // A second action from before scoring cannot replace the call or reset its buzzes.
    assert.equal((await game(wrong)).status, 409);
    assert.equal((await game(reset)).status, 409);

    s = await state();
    assert.equal(s.question.answeringBuzzId, second.id);
    const { data: { events } } = await admin("/api/admin/events");
    const leader = events.find((event) => event.id === eventId).leader;
    assert.equal(s.teams.find((team) => team.name === leader).score, 0);
    const [mark, ...snapshots] = await Promise.all([
      game({ action: "mark", buzzId: second.id, attempt, result: "correct" }), state(), state(), state(),
    ]);
    assert.equal(mark.status, 200);
    assert.deepEqual(mark.data, { points: POINTS.stealPoints });
    for (const snap of snapshots) {
      const correct = snap.question.buzzes.find((b) => b.id === second.id).result === "correct";
      assert.equal(snap.teams.find((t) => t.id === second.teamId).score, correct ? POINTS.stealPoints : 0);
      assert.equal(snap.question.revealed, correct);
    }

    s = await state();
    const byId = Object.fromEntries(s.teams.map((t) => [t.id, t.score]));
    assert.equal(byId[first.teamId], POINTS.wrongPoints);
    assert.equal(byId[second.teamId], POINTS.stealPoints);
    assert.equal(s.question.status, "closed");
    assert.equal(s.question.answeringBuzzId, null);
    assert.equal(s.question.revealed, true);
  });

  it("can hide an answer after a correct mark and protects the displayed prompt", async () => {
    const { event, question } = await state();
    const { rounds } = (await admin(roundsPath(eventId))).data;
    const round = rounds.find((r) => r.id === event.round.id);
    const other = { text: "A later question", answer: "A later answer" };
    assert.equal((await putPrompts(round, [other, PROMPT])).status, 409);
    assert.equal((await putPrompts(round, [PROMPT, other])).status, 200);
    assert.equal((await game({ action: "reveal", questionId: question.id, attempt: question.attempt, revealed: false })).status, 200);
    assert.equal((await state()).question.revealed, false);
  });

  it("shows the points awarded even after the round rules change", async () => {
    const { event, question } = await state();
    const roundPath = `/api/admin/rounds/${event.round.id}`;
    assert.equal((await admin(roundPath, { stealPoints: POINTS.stealPoints + 1 }, "PATCH")).status, 200);
    try {
      const { data } = await teams[0].call("/api/state");
      assert.equal(data.question.id, question.id);
      assert.equal(data.question.buzzes.find((buzz) => buzz.result === "correct").points, POINTS.stealPoints);
    } finally {
      assert.equal((await admin(roundPath, { stealPoints: POINTS.stealPoints }, "PATCH")).status, 200);
    }
  });

  it("keeps other teams' scores out of the snapshot when the leaderboard is hidden", async () => {
    const path = `/api/admin/events/${eventId}`;
    assert.equal((await admin(path, { showLeaderboard: false }, "PATCH")).status, 200);
    try {
      const { data } = await teams[0].call("/api/state");
      assert.deepEqual(data.teams.map((team) => team.id), [teams[0].id]);
      assert.equal(data.teamStanding.total, teams.length);
      assert.ok(data.question.buzzes.every((buzz) => buzz.teamId === teams[0].id || buzz.points === null));
      assert.equal((await state()).teams.length, teams.length);
    } finally {
      assert.equal((await admin(path, { showLeaderboard: true }, "PATCH")).status, 200);
    }
  });

  it("undo restores the previous call and reopens the question", async () => {
    const { question, staff } = await state();
    const undo = { action: "undo", questionId: question.id, callId: staff.lastCallId };
    const mark = { action: "mark", buzzId: question.buzzes[1].id, attempt: question.attempt, result: "correct" };
    assert.equal((await game(undo)).status, 200);
    assert.equal((await game(undo)).status, 409);
    assert.equal((await game(mark)).status, 409, "a pending mark from before Undo must fail");
    let s = await state();
    assert.equal((await game({ ...mark, attempt: s.question.attempt })).status, 200);
    assert.equal((await game(undo)).status, 409, "the same buzz now has a different scoring call");
    assert.equal((await game({ ...undo, callId: (await state()).staff.lastCallId })).status, 200);
    s = await state();
    const second = s.question.buzzes[1];
    assert.equal(second.result, null);
    assert.equal(s.question.answeringBuzzId, second.id);
    assert.equal(s.question.status, "open");
    assert.equal(s.teams.find((t) => t.id === second.teamId).score, 0);
    assert.equal(s.question.buzzes[0].result, "wrong");
  });

  it("reset with undo clears buzzes and this question's points", async () => {
    const { event, question, staff } = await state();
    const reset = { action: "reset", questionId: question.id, attempt: question.attempt, lastCallId: staff.lastCallId };
    assert.equal((await game(reset)).status, 200);
    assert.equal((await game(reset)).status, 409);
    const kept = await state();
    assert.ok(kept.teams.some((t) => t.score === POINTS.wrongPoints));
    assert.equal(kept.staff.lastCallId, null);
    assert.equal(kept.staff.hasScoring, true);
    assert.equal((await game({ ...reset, attempt: kept.question.attempt, lastCallId: null, undoPoints: true })).status, 200);
    assert.equal((await game({ action: "status", questionId: question.id, attempt: question.attempt, status: "closed" })).status, 409);
    assert.equal((await game({ action: "reveal", questionId: question.id, attempt: question.attempt, revealed: true })).status, 409);
    assert.equal((await game({ action: "next", eventId, roundId: event.round.id, questionId: question.id, attempt: question.attempt })).status, 409);
    const late = await teams[0].call("/api/team", { action: "buzz", questionId: question.id, attempt: question.attempt });
    assert.deepEqual(late.data, { ok: false, reason: "stale" });
    const s = await state();
    assert.equal(s.question.buzzes.length, 0);
    assert.equal(s.question.revealed, false);
    assert.equal(s.question.status, "open");
    assert.ok(s.teams.every((t) => t.score === 0));
  });

  it("closes the question once every team has answered wrong", async () => {
    const q = (await state()).question;
    for (const t of teams) await t.call("/api/team", { action: "buzz", questionId: q.id, attempt: q.attempt });
    for (let i = 0; i < teams.length; i++) {
      const s = await state();
      assert.equal((await game({ action: "mark", buzzId: s.question.answeringBuzzId, attempt: s.question.attempt, result: "wrong" })).status, 200);
    }
    const s = await state();
    assert.equal(s.question.status, "closed");
    assert.equal((await game({ action: "status", questionId: q.id, attempt: q.attempt, status: "open" })).status, 409, "an old open can't reopen a closed question");
    const { wrongPoints, stealWrongPoints } = POINTS;
    assert.deepEqual(s.question.buzzes.map((b) => s.teams.find((t) => t.id === b.teamId).score), [wrongPoints, stealWrongPoints, stealWrongPoints]);
  });

  it("rejects buzzes on a stale or locked question", async () => {
    const { event, question: old } = await state();
    assert.equal((await game({ action: "next", eventId, roundId: event.round.id, questionId: old.id, attempt: old.attempt, open: false })).status, 200);
    const stale = await teams[0].call("/api/team", { action: "buzz", questionId: old.id, attempt: old.attempt });
    assert.deepEqual(stale.data, { ok: false, reason: "stale" });

    const q = (await state()).question;
    assert.equal((await game({ action: "reset", questionId: old.id, attempt: old.attempt, lastCallId: null })).status, 409);
    const locked = await teams[0].call("/api/team", { action: "buzz", questionId: q.id, attempt: q.attempt });
    assert.deepEqual(locked.data, { ok: false, reason: "locked" });

    const status = (attempt, status) => game({ action: "status", questionId: q.id, attempt, status });
    assert.equal((await status(q.attempt, "open")).status, 200);
    const { attempt } = (await state()).question;
    assert.equal((await status(attempt, "locked")).status, 200);
    assert.equal((await status(attempt, "open")).status, 200);
    const delayed = await teams[0].call("/api/team", { action: "buzz", questionId: q.id, attempt });
    assert.deepEqual(delayed.data, { ok: false, reason: "stale" });
  });

  it("won't delete an event while it's live", async () => {
    const res = await admin(`/api/admin/events/${eventId}`, undefined, "DELETE");
    assert.equal(res.status, 409);
  });

  it("protects live scoring history from team and current-round deletion", async () => {
    const { event, question } = await state();
    assert.equal((await admin(`/api/admin/teams/${teams[0].id}`, undefined, "DELETE")).status, 409);
    assert.equal((await admin(`/api/admin/rounds/${event.round.id}`, undefined, "DELETE")).status, 409);
    assert.equal((await state()).question.id, question.id);
  });
});

describe("access control", () => {
  it("signs a team out everywhere when its password changes", async () => {
    await admin(`/api/admin/teams/${teams[2].id}`, { password: "newpass99" }, "PATCH");
    const res = await teams[2].call("/api/state");
    assert.equal(res.status, 401);
  });

  it("keeps teams out of staff and admin actions", async () => {
    assert.equal((await teams[0].call("/api/game", { action: "next", open: true })).status, 403);
    assert.equal((await teams[0].call(`/api/admin/events/${eventId}/results`)).status, 403);
    assert.equal(scoreOf(await state(), 0), POINTS.wrongPoints);
  });

  it("keeps admins from buzzing", async () => {
    const q = (await state()).question;
    assert.equal((await admin("/api/team", { action: "buzz", questionId: q.id })).status, 403);
  });

  it("lets staff run the game but not set it up", { skip: !STAFF && "STAFF_PASSWORD not set" }, async () => {
    const staff = client();
    assert.equal((await staff("/api/auth/staff", { password: STAFF })).status, 200);
    const { question } = await state();
    assert.equal((await staff("/api/game", { action: "status", questionId: question.id, attempt: question.attempt, status: "open" })).status, 200);
    assert.equal((await staff("/api/team")).status, 403);
    assert.equal((await staff(`/api/admin/events/${eventId}/results`)).status, 200);
    assert.equal((await staff("/api/admin/events")).status, 403);
    assert.equal((await staff(`/api/admin/events/${eventId}/teams`, { teams: [{ name: "Sneaky" }] })).status, 403);
    assert.equal((await staff(`/api/admin/teams/${teams[0].id}`, { password: "hijack123" }, "PATCH")).status, 403);
  });

  it("ends the event and shuts its teams out", async () => {
    assert.equal((await game({ action: "end", eventId })).status, 200);
    const view = (await teams[0].call("/api/state")).data;
    assert.equal(view.event, null);
    assert.deepEqual(view.teams, []);
    assert.equal(view.staff, null);
    const results = (await admin(`/api/admin/events/${eventId}/results`)).data;
    const score = results.teams.find((team) => team.id === teams[0].id).score;
    const { status, data } = await teams[0].call("/api/team");
    assert.equal(status, 200);
    assert.deepEqual(data, { finalStanding: { score, rank: results.teams.filter((team) => team.score > score).length + 1, total: results.teams.length } });
    const buzz = await teams[0].call("/api/team", { action: "buzz", questionId: crypto.randomUUID(), attempt: null });
    assert.deepEqual(buzz.data, { ok: false, reason: "not-live" });
    assert.equal((await teams[0].call("/api/team", { action: "sound", sound: "classic" })).status, 409);
    assert.equal((await client()("/api/auth/team", { username: teams[0].username, password: PASSWORD })).status, 409);
  });

  it("shows the ended event's podium on the stage", async () => {
    const { staff } = await state();
    assert.equal(staff.finale.id, eventId);
    assert.equal(staff.finale.teams.length, 3);
    const scores = staff.finale.teams.map((t) => t.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  });

  it("keeps results after the event ends", async () => {
    const res = await admin(`/api/admin/events/${eventId}/results`);
    assert.equal(res.status, 200);
    assert.equal(res.data.teams.length, 3);
    assert.ok(res.data.log.length > 0);
  });

  it("keeps the previous round's question closed when switching rounds", async () => {
    assert.equal((await admin(statusPath(eventId), { to: "resume" })).status, 200);
    const { question, rounds } = await state();
    const prompt = { text: "What does || do?", answer: "Logical OR", options: [], image: null };
    const { rounds: editable } = (await admin(roundsPath(eventId))).data;
    assert.equal((await putPrompts(editable[1], [prompt])).status, 200);
    const change = { action: "round", eventId, fromRoundId: rounds[0].id, questionId: question.id };
    assert.equal((await game({ ...change, roundId: rounds[1].id })).status, 200);
    assert.equal((await game({ ...change, roundId: rounds[2].id })).status, 409);
    assert.equal((await game({ action: "adjust", eventId, roundId: rounds[0].id, teamId: teams[0].id, points: 1 })).status, 409);
    assert.deepEqual((await teams[0].call("/api/team")).data, { finalStanding: null });
    assert.equal((await state()).question, null);
    assert.equal((await game({ action: "reset", questionId: question.id, attempt: question.attempt, lastCallId: null })).status, 409);
    assert.equal((await game({ action: "next", eventId, roundId: rounds[0].id, questionId: question.id, attempt: question.attempt })).status, 409);
    assert.equal((await game({ action: "stage", eventId, view: "board" })).status, 200);
    assert.equal((await game({ action: "next", eventId, roundId: rounds[1].id, questionId: null, attempt: null })).status, 200);
    const next = await state();
    assert.equal(next.event.stageView, "live", "a new question puts the stage back on the game");
    assert.equal(next.question.number, 1);
    assert.deepEqual(next.staff.prompt, prompt);
    assert.equal((await game({ action: "end", eventId })).status, 200);
  });

  it("rejects stale lifecycle commands and resume while another event is open", async () => {
    assert.equal((await admin(statusPath(laterEventId), { to: "open" })).status, 200);
    assert.equal((await game({ action: "live", eventId })).status, 409);
    assert.equal((await game({ action: "live", eventId: laterEventId })).status, 200);
    assert.equal((await game({ action: "end", eventId })).status, 409);
    assert.equal((await admin(statusPath(eventId), { to: "resume" })).status, 409);
    assert.equal((await state()).event.id, laterEventId);
    const { data } = await teams[0].call("/api/state");
    assert.equal(data.event, null);
    const { data: { rounds } } = await admin(`/api/admin/events/${eventId}/rounds`);
    assert.equal((await game({ action: "round", eventId, fromRoundId: rounds[0].id, questionId: null, roundId: rounds[1].id })).status, 409);
    assert.equal((await game({ action: "end", eventId: laterEventId })).status, 200);
  });

  it("won't resume an ended event after all its rounds are removed", async () => {
    const { data: { rounds } } = await admin(`/api/admin/events/${laterEventId}/rounds`);
    for (const round of rounds) {
      assert.equal((await admin(`/api/admin/rounds/${round.id}`, undefined, "DELETE")).status, 200);
    }
    assert.equal((await admin(statusPath(laterEventId), { to: "resume" })).status, 409);
    assert.equal((await state()).event, null);
  });
});
