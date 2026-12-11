// Shapes shared by the server (API routes) and the browser. Keep this file free of server imports.

export type Role = "admin" | "staff" | "team";

export type Round = {
  id: string;
  name: string;
  position: number;
  correctPoints: number;
  wrongPoints: number;
  stealPoints: number;
  stealWrongPoints: number;
};

export type EventStatus = "draft" | "open" | "live" | "ended";
export type QuestionStatus = "locked" | "open" | "closed";
/** What the projector shows: the game as it happens, or an overview slide the host put up. */
export type StageView = "live" | "rounds" | "board";
export const STAGE_VIEWS = ["live", "rounds", "board"] as const satisfies readonly StageView[];
export type BuzzResult = "correct" | "wrong" | null;

export type Buzz = {
  id: string;
  teamId: string;
  /** Milliseconds after the first buzz of this question (0 for the first). */
  gapMs: number;
  result: BuzzResult;
  points: number | null;
};

export type SnapshotTeam = {
  id: string;
  name: string;
  color: string;
  sound: string;
  /** Signed in at least once for this event. */
  checkedIn: boolean;
  online: boolean;
  score: number;
};

/**
 * Everything a live screen needs, pushed over /api/stream whenever the game changes.
 * Teams get this with `staff` set to null, so question text and answers never reach them.
 */
export type GameSnapshot = {
  version: number;
  orgName: string;
  event: {
    id: string;
    name: string;
    status: Exclude<EventStatus, "draft" | "ended">;
    showLeaderboard: boolean;
    tagline: string;
    theme: string;
    stageView: StageView;
    round: Round | null;
  } | null;
  question: {
    id: string;
    number: number;
    status: QuestionStatus;
    /** Identifies the current attempt. Reopening, resetting and undoing can start a new one. */
    attempt: string | null;
    buzzes: Buzz[];
    /** The answer is visible on the stage. */
    revealed: boolean;
    /** Buzz id of the team that should answer now, if any. */
    answeringBuzzId: string | null;
  } | null;
  /** Teams visible to this viewer, sorted by score (desc). */
  teams: SnapshotTeam[];
  /** The signed-in team's own standing, including when the leaderboard is hidden. */
  teamStanding?: { rank: number; total: number };
  rounds: Round[];
  /** Staff-only extras. */
  staff: {
    /** The prepared question for the current number in this round, if the admin added one. */
    prompt: PreparedQuestion | null;
    /** How many prepared questions the current round has. */
    promptCount: number;
    /** Identifies the latest call still attached to a buzz on this attempt. */
    lastCallId: string | null;
    /** Includes points retained by a previous reset of the same question. */
    hasScoring: boolean;
    /** The event that just ended, for the podium on the stage. Set only while no event is open. */
    finale: Finale | null;
  } | null;
};

export type Finale = {
  id: string;
  name: string;
  tagline: string;
  theme: string;
  /** Sorted by score (desc). */
  teams: { id: string; name: string; color: string; members: string[]; score: number }[];
};

/**
 * A question the admin wrote ahead of time. With `options` it's multiple choice and
 * `answer` is the correct option's text; without, `answer` is the expected answer. `image` is
 * the id of an uploaded picture (served at /api/images/{id}), such as a code screenshot.
 */
export type PreparedQuestion = { text: string; answer: string; options: string[]; image: string | null };

/** Limits for multiple-choice questions. */
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 8;

export type Me = { role: Role; teamId?: string; teamName?: string; eventId?: string };

export const BUZZER_SOUNDS = [
  { id: "classic", label: "Game show" },
  { id: "horn", label: "Air horn" },
  { id: "fart", label: "Fart" },
  { id: "duck", label: "Duck" },
  { id: "honk", label: "Clown honk" },
  { id: "trombone", label: "Sad trombone" },
  { id: "chicken", label: "Rubber chicken" },
  { id: "meow", label: "Meow" },
  { id: "whistle", label: "Slide whistle" },
  { id: "boing", label: "Boing" },
  { id: "cowbell", label: "Cowbell" },
  { id: "laser", label: "Laser" },
  { id: "coin", label: "Retro coin" },
  { id: "drum", label: "Drum hit" },
  { id: "silent", label: "Silent" },
] as const;

export const GENERATED_PASSWORD_BYTES = 9;

export const TEAM_COLORS = [
  "#3fb950", "#58a6ff", "#f778ba", "#d29922", "#a371f7",
  "#ff7b72", "#39c5cf", "#e3b341", "#7ee787", "#ffa657",
] as const;
