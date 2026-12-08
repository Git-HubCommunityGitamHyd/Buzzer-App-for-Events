// End-to-end game flow against a running server (npm run dev, then npm test).
// Creates its own teams, round and session, and removes them afterwards. It refuses to run
// while another session is open, so it can never touch a real game in progress.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const ADMIN = process.env.ADMIN_PASSWORD;
const tag = `t${Date.now().toString(36)}`;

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
let roundId;
let sessionId;

const game = (body) => admin("/api/game", body);
const state = async () => (await admin("/api/state")).data;
const scoreOf = (s, i) => s.teams.find((t) => t.id === teams[i].id)?.score;

before(async () => {
  assert.ok(ADMIN, "ADMIN_PASSWORD must be set (it is read from .env.local)");
  assert.equal((await admin("/api/auth/staff", { password: ADMIN })).status, 200);
  const s = await state();
  if (s.session) throw new Error(`Session "${s.session.name}" is open. End it before running tests.`);

  const r = await admin("/api/admin/rounds", { name: `${tag} round`, correctPoints: 10, wrongPoints: -5, stealPoints: 4, stealWrongPoints: -1 });
  roundId = r.data.id;
  for (const n of [1, 2, 3]) {
    const username = `${tag}-${n}`;
    const res = await admin("/api/admin/teams", { name: `Test ${n}`, username, password: "pass1234", color: "#58a6ff" });
    const call = client();
    assert.equal((await call("/api/auth/team", { username, password: "pass1234" })).status, 200);
    teams.push({ id: res.data.id, username, call });
  }
  sessionId = (await game({ action: "create", name: `${tag} session` })).data.id;
  await game({ action: "round", roundId });
  for (const t of teams) assert.equal((await t.call("/api/team", { action: "join" })).status, 200);
});

after(async () => {
  if (sessionId) {
    await game({ action: "end" });
    await admin(`/api/admin/sessions/${sessionId}`, undefined, "DELETE");
  }
  for (const t of teams) await admin(`/api/admin/teams/${t.id}`, undefined, "DELETE");
  if (roundId) await admin(`/api/admin/rounds/${roundId}`, undefined, "DELETE");
});

describe("buzzer flow", () => {
  it("rejects buzzes before the session is live", async () => {
    const res = await teams[0].call("/api/team", { action: "buzz", questionId: crypto.randomUUID() });
    assert.deepEqual(res.data, { ok: false, reason: "not-live" });
  });

  it("orders simultaneous buzzes and gives each team one slot", async () => {
    await game({ action: "live" });
    await game({ action: "next", open: true });
    const q = (await state()).question;

    const results = await Promise.all(teams.map((t) => t.call("/api/team", { action: "buzz", questionId: q.id })));
    const positions = results.map((r) => r.data.position).sort();
    assert.deepEqual(positions, [1, 2, 3]);

    const again = await teams[0].call("/api/team", { action: "buzz", questionId: q.id });
    assert.deepEqual(again.data, { ok: false, reason: "already" });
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
    assert.equal((await game({ action: "mark", buzzId: second.id, result: "correct" })).status, 200);

    s = await state();
    const byId = Object.fromEntries(s.teams.map((t) => [t.id, t.score]));
    assert.equal(byId[first.teamId], -5);
    assert.equal(byId[second.teamId], 4);
    assert.equal(s.question.status, "closed");
    assert.equal(s.question.answeringBuzzId, null);
  });

  it("undo restores the previous call and reopens the question", async () => {
    assert.equal((await game({ action: "undo" })).status, 200);
    const s = await state();
    const second = s.question.buzzes[1];
    assert.equal(second.result, null);
    assert.equal(s.question.answeringBuzzId, second.id);
    assert.equal(s.question.status, "open");
    assert.equal(s.teams.find((t) => t.id === second.teamId).score, 0);
  });

  it("reset with undo clears buzzes and this question's points", async () => {
    assert.equal((await game({ action: "reset", undoPoints: true })).status, 200);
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
    // First wrong is -5, the two steal misses are -1 each.
    assert.deepEqual(s.question.buzzes.map((b) => s.teams.find((t) => t.id === b.teamId).score), [-5, -1, -1]);
  });

  it("rejects buzzes on a stale or locked question", async () => {
    const old = (await state()).question.id;
    await game({ action: "next", open: false });
    const stale = await teams[0].call("/api/team", { action: "buzz", questionId: old });
    assert.deepEqual(stale.data, { ok: false, reason: "stale" });

    const q = (await state()).question;
    const locked = await teams[0].call("/api/team", { action: "buzz", questionId: q.id });
    assert.deepEqual(locked.data, { ok: false, reason: "locked" });
  });

  it("signs a team out everywhere when its password changes", async () => {
    await admin(`/api/admin/teams/${teams[2].id}`, { password: "newpass99" }, "PATCH");
    const res = await teams[2].call("/api/team", { action: "join" });
    assert.equal(res.status, 401);
  });

  it("keeps teams out of staff actions", async () => {
    const res = await teams[0].call("/api/game", { action: "next", open: true });
    assert.equal(res.status, 403);
    assert.equal(scoreOf(await state(), 0), -5);
  });
});
