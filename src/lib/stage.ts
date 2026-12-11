// Decides what the projector shows from the live snapshot. Pure, so the stage page, the
// theme preview and tests all use the same rules:
//   no event          -> the podium of an event that just ended, or an idle card
//   open (check-in)   -> welcome with the join QR and who has signed in
//   live              -> the host's overview slide (rounds, leaderboard), or the game:
//                        round card until the first question, then the question with the
//                        buzz, steal and correct moments on top of it.
// The answer only appears once the host reveals it or a team gets it right.
import type { GameSnapshot, PreparedQuestion, QuestionStatus, Round } from "./types";
import { DEFAULT_THEME } from "./themes";

export type StageTeam = { id: string; name: string; color: string };
/** A round with its position, which picks its color (r1..r3) on the stage. */
export type StageRound = Round & { index: number };

export type Answering = {
  team: StageTeam;
  steal: boolean;
  /** The team that just got it wrong and what it cost them, for the steal banner. */
  after: { team: StageTeam; points: number | null } | null;
  /** Teams waiting behind the answering one, with their time behind the first buzz. */
  queue: { team: StageTeam; gapMs: number }[];
};

export type StageScene =
  | { kind: "idle"; org: string }
  | { kind: "welcome"; title: string; kicker: string; joinUrl: string; teams: (StageTeam & { checkedIn: boolean })[] }
  | { kind: "rounds"; rounds: StageRound[] }
  | { kind: "roundcard"; round: StageRound; promptCount: number }
  | {
      kind: "question";
      round: StageRound;
      number: number;
      total: number;
      prompt: PreparedQuestion | null;
      status: QuestionStatus;
      revealed: boolean;
      /** Every team, in a stable order, with whether it buzzed on this question. */
      dots: (StageTeam & { buzzed: boolean })[];
      answering: (Answering & { buzzId: string }) | null;
      correct: { team: StageTeam; points: number | null; buzzId: string } | null;
    }
  | { kind: "board"; rows: (StageTeam & { score: number })[] }
  | { kind: "podium"; title: string; places: (StageTeam & { members: string[]; score: number; place: number })[] };

export type StageModel = {
  theme: string;
  /** Event name and org, for theme art that prints them. */
  title: string;
  org: string;
  scene: StageScene;
  /** Changes when the slide changes, so the stage animates between slides but not within one. */
  key: string;
};

const team = (t: StageTeam): StageTeam => ({ id: t.id, name: t.name, color: t.color });

/** The join URL as shown on the slide: no protocol, no trailing slash. */
export function displayUrl(url: string) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function stageModel(snap: GameSnapshot, joinUrl: string): StageModel {
  const event = snap.event;
  const org = snap.orgName;

  if (!event) {
    const finale = snap.staff?.finale;
    if (!finale) return { theme: DEFAULT_THEME, title: org, org, key: "idle", scene: { kind: "idle", org } };
    return {
      theme: finale.theme, title: finale.name, org, key: `podium:${finale.id}`,
      scene: {
        kind: "podium", title: finale.name,
        // Tied teams share a place.
        places: finale.teams.slice(0, 3).map((t) => ({
          ...team(t), members: t.members, score: t.score, place: finale.teams.filter((x) => x.score > t.score).length + 1,
        })),
      },
    };
  }

  const base = { theme: event.theme, title: event.name, org };
  const rounds: StageRound[] = snap.rounds.map((r, index) => ({ ...r, index }));
  const kicker = [org, event.tagline].filter(Boolean).join(" · ");

  if (event.status === "open") {
    return {
      ...base, key: "welcome",
      scene: { kind: "welcome", title: event.name, kicker, joinUrl, teams: snap.teams.map((t) => ({ ...team(t), checkedIn: t.checkedIn })) },
    };
  }
  if (event.stageView === "rounds") return { ...base, key: "rounds", scene: { kind: "rounds", rounds } };
  if (event.stageView === "board") {
    return { ...base, key: "board", scene: { kind: "board", rows: snap.teams.map((t) => ({ ...team(t), score: t.score })) } };
  }

  const round = rounds.find((r) => r.id === event.round?.id);
  if (!round) return { ...base, key: "rounds", scene: { kind: "rounds", rounds } };
  const promptCount = snap.staff?.promptCount ?? 0;
  const q = snap.question;
  if (!q) return { ...base, key: `roundcard:${round.id}`, scene: { kind: "roundcard", round, promptCount } };

  const byId = new Map(snap.teams.map((t) => [t.id, team(t)]));
  const known = (id: string) => byId.get(id) ?? { id, name: "Removed team", color: "#8b949e" };
  const buzzed = new Set(q.buzzes.map((b) => b.teamId));
  const dots = [...snap.teams]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({ ...team(t), buzzed: buzzed.has(t.id) }));

  const correctBuzz = q.buzzes.find((b) => b.result === "correct");
  const answeringIndex = q.buzzes.findIndex((b) => b.id === q.answeringBuzzId);
  let answering: (Answering & { buzzId: string }) | null = null;
  if (answeringIndex >= 0) {
    const b = q.buzzes[answeringIndex];
    const wrong = q.buzzes.slice(0, answeringIndex).filter((x) => x.result === "wrong");
    const last = wrong.at(-1);
    answering = {
      buzzId: b.id,
      team: known(b.teamId),
      steal: wrong.length > 0,
      after: last ? { team: known(last.teamId), points: last.points } : null,
      queue: q.buzzes.slice(answeringIndex + 1).filter((x) => x.result === null).map((x) => ({ team: known(x.teamId), gapMs: x.gapMs })),
    };
  }

  return {
    ...base, key: `question:${q.id}`,
    scene: {
      kind: "question", round, number: q.number, total: promptCount,
      prompt: snap.staff?.prompt ?? null,
      status: q.status,
      revealed: q.revealed,
      dots, answering,
      correct: correctBuzz ? { team: known(correctBuzz.teamId), points: correctBuzz.points, buzzId: correctBuzz.id } : null,
    },
  };
}
