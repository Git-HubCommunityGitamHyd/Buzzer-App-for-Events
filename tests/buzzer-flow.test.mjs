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
};

/** Tiny client that keeps the login cookie like a browser would. */
function client() {
  let cookie = "";
  return async function call(path, body, method) {
    const res = await fetch(BASE + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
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

before(async () => {
  assert.ok(ADMIN, "ADMIN_PASSWORD must be set (it is read from .env.local)");
  assert.equal((await admin("/api/auth/staff", { password: ADMIN })).status, 200);
  const s = await state();
  if (s.event) throw new Error(`Event "${s.event.name}" is open. End it before running tests.`);

  eventId = (await admin("/api/admin/events", { name: `${tag} event` })).data.id;
  const { rounds } = (await admin(`/api/admin/events/${eventId}/rounds`)).data;
  assert.ok(rounds.length > 0, "new events start with default rounds");
  await admin(`/api/admin/rounds/${rounds[0].id}`, POINTS, "PATCH");
  await admin(`/api/admin/rounds/${rounds[0].id}/prompts`, { prompts: [PROMPT] }, "PUT");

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
    const put = (prompts) => admin(`/api/admin/rounds/${rounds[1].id}/prompts`, { prompts }, "PUT");
    assert.equal((await put([{ text: "Q", answer: "C", options: ["A", "B"] }])).status, 400, "answer must be an option");
    assert.equal((await put([{ text: "Q", answer: "A", options: ["A"] }])).status, 400, "needs two options");
    assert.equal((await put([{ text: "Q", answer: "A", options: ["A", "a"] }])).status, 400, "options must differ");
    assert.equal((await put([{ text: "Q", answer: "B", options: ["A", "B"] }, { text: "Open one", answer: "" }])).status, 200);
    const saved = (await admin(`/api/admin/events/${eventId}/rounds`)).data.rounds[1].prompts;
    assert.deepEqual(saved, [{ text: "Q", answer: "B", options: ["A", "B"] }, { text: "Open one", answer: "", options: [] }]);
  });

  it("generates logins for teams added without one", async () => {
    const draft = (await admin("/api/admin/events", { name: `${tag} later` })).data.id;
    laterEventId = draft;
    const res = await admin(`/api/admin/events/${draft}/teams`, { teams: [{ name: "Null Pointers!", members: ["Asha"] }] });
    assert.equal(res.status, 200);
    const [c] = res.data.created;
    assert.equal(c.username, "null-pointers");
    assert.ok(c.password.length >= 8);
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
});

describe("buzzer flow", () => {
  it("rejects buzzes before the event is live", async () => {
    const res = await teams[0].call("/api/team", { action: "buzz", questionId: crypto.randomUUID() });
    assert.deepEqual(res.data, { ok: false, reason: "not-live" });
  });

  it("orders simultaneous buzzes and gives each team one slot", async () => {
    assert.equal((await game({ action: "live", eventId })).status, 200);
    await game({ action: "next", eventId, open: true });
    const q = (await state()).question;

    const results = await Promise.all(teams.map((t) => t.call("/api/team", { action: "buzz", questionId: q.id })));
    const positions = results.map((r) => r.data.position).sort();
    assert.deepEqual(positions, [1, 2, 3]);

    const again = await teams[0].call("/api/team", { action: "buzz", questionId: q.id });
    assert.deepEqual(again.data, { ok: false, reason: "already" });
  });

  it("shows the prepared question to staff and never to teams", async () => {
    const staffView = await state();
    assert.deepEqual(staffView.staff.prompt, PROMPT);
    const teamView = await teams[0].call("/api/state");
    assert.equal(teamView.data.staff, null);
    assert.ok(!JSON.stringify(teamView.data).includes(PROMPT.answer));
  });

  it("scores the first answer, then steals with steal points", async () => {
    let s = await state();
    const [first, second] = s.question.buzzes;
    assert.equal(s.question.answeringBuzzId, first.id);

    assert.equal((await game({ action: "mark", buzzId: first.id, result: "wrong" })).status, 200);
    // A double tap on the same call is refused instead of scoring twice.
    assert.equal((await game({ action: "mark", buzzId: first.id, result: "wrong" })).status, 409);

    s = await state();
    assert.equal(s.question.answeringBuzzId, second.id);
    const { data: { events } } = await admin("/api/admin/events");
    const leader = events.find((event) => event.id === eventId).leader;
    assert.equal(s.teams.find((team) => team.name === leader).score, 0);
    assert.equal((await game({ action: "mark", buzzId: second.id, result: "correct" })).status, 200);

    s = await state();
    const byId = Object.fromEntries(s.teams.map((t) => [t.id, t.score]));
    assert.equal(byId[first.teamId], POINTS.wrongPoints);
    assert.equal(byId[second.teamId], POINTS.stealPoints);
    assert.equal(s.question.status, "closed");
    assert.equal(s.question.answeringBuzzId, null);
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
    assert.equal((await game({ action: "undo", questionId: (await state()).question.id })).status, 200);
    const s = await state();
    const second = s.question.buzzes[1];
    assert.equal(second.result, null);
    assert.equal(s.question.answeringBuzzId, second.id);
    assert.equal(s.question.status, "open");
    assert.equal(s.teams.find((t) => t.id === second.teamId).score, 0);
  });

  it("reset with undo clears buzzes and this question's points", async () => {
    assert.equal((await game({ action: "reset", questionId: (await state()).question.id, undoPoints: true })).status, 200);
    const s = await state();
    assert.equal(s.question.buzzes.length, 0);
    assert.equal(s.question.status, "open");
    assert.ok(s.teams.every((t) => t.score === 0));
  });

  it("closes the question once every team has answered wrong", async () => {
    const q = (await state()).question;
    for (const t of teams) await t.call("/api/team", { action: "buzz", questionId: q.id });
    for (let i = 0; i < teams.length; i++) {
      const s = await state();
      await game({ action: "mark", buzzId: s.question.answeringBuzzId, result: "wrong" });
    }
    const s = await state();
    assert.equal(s.question.status, "closed");
    const { wrongPoints, stealWrongPoints } = POINTS;
    assert.deepEqual(s.question.buzzes.map((b) => s.teams.find((t) => t.id === b.teamId).score), [wrongPoints, stealWrongPoints, stealWrongPoints]);
  });

  it("rejects buzzes on a stale or locked question", async () => {
    const old = (await state()).question.id;
    await game({ action: "next", eventId, open: false });
    const stale = await teams[0].call("/api/team", { action: "buzz", questionId: old });
    assert.deepEqual(stale.data, { ok: false, reason: "stale" });

    const q = (await state()).question;
    assert.equal((await game({ action: "reset", questionId: old })).status, 409);
    const locked = await teams[0].call("/api/team", { action: "buzz", questionId: q.id });
    assert.deepEqual(locked.data, { ok: false, reason: "locked" });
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
    assert.equal((await staff("/api/game", { action: "status", questionId: (await state()).question.id, status: "open" })).status, 200);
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
    const buzz = await teams[0].call("/api/team", { action: "buzz", questionId: crypto.randomUUID() });
    assert.deepEqual(buzz.data, { ok: false, reason: "not-live" });
    assert.equal((await teams[0].call("/api/team", { action: "sound", sound: "classic" })).status, 409);
    assert.equal((await client()("/api/auth/team", { username: teams[0].username, password: PASSWORD })).status, 409);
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
    const prompt = { text: "What does || do?", answer: "Logical OR", options: [] };
    assert.equal((await admin(`/api/admin/rounds/${rounds[1].id}/prompts`, { prompts: [prompt] }, "PUT")).status, 200);
    assert.equal((await game({ action: "round", roundId: rounds[1].id })).status, 200);
    assert.equal((await state()).question, null);
    assert.equal((await game({ action: "reset", questionId: question.id })).status, 409);
    assert.equal((await game({ action: "next", eventId })).status, 200);
    const next = await state();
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
    assert.equal((await game({ action: "round", roundId: rounds[0].id })).status, 404);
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
