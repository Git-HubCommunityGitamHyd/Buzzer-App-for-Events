// Sample slides for previewing a theme in Settings before the event has real data. The
// content is deliberately general (not tech), since themes are for any club's quiz.
import type { StageModel, StageRound, StageScene } from "@/lib/stage";

export const PREVIEW_SLIDES = [
  { id: "welcome", label: "Welcome" },
  { id: "question", label: "Question" },
  { id: "buzz", label: "Buzz" },
  { id: "correct", label: "Correct" },
  { id: "board", label: "Leaderboard" },
  { id: "podium", label: "Podium" },
] as const;
export type PreviewSlide = (typeof PREVIEW_SLIDES)[number]["id"];

const TEAMS = [
  { id: "t1", name: "Know-It-Alls", color: "#3fb950" },
  { id: "t2", name: "Quizzards", color: "#58a6ff" },
  { id: "t3", name: "Mind Benders", color: "#f778ba" },
  { id: "t4", name: "Fact Hunters", color: "#d29922" },
  { id: "t5", name: "The Underdogs", color: "#a371f7" },
  { id: "t6", name: "Last Minute", color: "#39c5cf" },
];
const SCORES = [24, 19, 15, 8, 3, -2];
const ROUND: StageRound = { id: "r2", name: "General Knowledge", position: 1, index: 1, correctPoints: 5, wrongPoints: -3, stealPoints: 3, stealWrongPoints: 0 };
const PROMPT = { text: "Which planet has the most known moons?", options: ["Jupiter", "Saturn", "Uranus", "Neptune"], answer: "Saturn", image: null };

function question(answering: boolean, correct: boolean): StageScene {
  return {
    kind: "question", round: ROUND, number: 7, total: 20, prompt: PROMPT,
    status: correct ? "closed" : answering ? "locked" : "open", revealed: correct,
    dots: TEAMS.map((t, i) => ({ ...t, buzzed: (answering || correct) && i < 4 })),
    answering: answering ? { buzzId: "b1", team: TEAMS[1], steal: false, after: null, queue: TEAMS.slice(2, 4).map((t, i) => ({ team: t, gapMs: 280 + i * 410 })) } : null,
    correct: correct ? { buzzId: "b1", team: TEAMS[1], points: 5 } : null,
  };
}

export function sampleStage(slide: PreviewSlide, { theme, title, org }: { theme: string; title: string; org: string }): StageModel {
  const scenes: Record<PreviewSlide, StageScene> = {
    welcome: { kind: "welcome", title, kicker: org, joinUrl: "https://example.com/play", teams: TEAMS.map((t, i) => ({ ...t, checkedIn: i !== 4 })) },
    question: question(false, false),
    buzz: question(true, false),
    correct: question(false, true),
    board: { kind: "board", rows: TEAMS.map((t, i) => ({ ...t, score: SCORES[i] })) },
    podium: { kind: "podium", title, places: TEAMS.slice(0, 3).map((t, i) => ({ ...t, members: ["Asha", "Ravi"], score: SCORES[i], place: i + 1 })) },
  };
  return { theme, title, org, scene: scenes[slide], key: slide };
}
