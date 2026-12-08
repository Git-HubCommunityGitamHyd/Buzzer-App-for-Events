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

export type SessionStatus = "lobby" | "live" | "ended";
export type QuestionStatus = "locked" | "open" | "closed";
export type BuzzResult = "correct" | "wrong" | null;

export type Buzz = {
  id: string;
  teamId: string;
  /** Milliseconds after the first buzz of this question (0 for the first). */
  gapMs: number;
  result: BuzzResult;
};

export type SnapshotTeam = {
  id: string;
  name: string;
  color: string;
  sound: string;
  online: boolean;
  score: number;
};

/** Everything a live screen needs, pushed over /api/stream whenever the game changes. */
export type GameSnapshot = {
  version: number;
  eventName: string;
  showLeaderboardToTeams: boolean;
  session: {
    id: string;
    name: string;
    status: SessionStatus;
    round: Round | null;
  } | null;
  question: {
    id: string;
    number: number;
    status: QuestionStatus;
    buzzes: Buzz[];
    /** Buzz id of the team that should answer now, if any. */
    answeringBuzzId: string | null;
  } | null;
  /** Teams that joined the active session, sorted by score (desc). */
  teams: SnapshotTeam[];
  rounds: Round[];
};

export type Me = { role: Role; teamId?: string; teamName?: string };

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

export const TEAM_COLORS = [
  "#3fb950", "#58a6ff", "#f778ba", "#d29922", "#a371f7",
  "#ff7b72", "#39c5cf", "#e3b341", "#7ee787", "#ffa657",
] as const;
