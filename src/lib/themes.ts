// Stage themes an admin can pick per event. The look of each one lives in
// src/components/stage/stage.css (tokens) and decor.ts (background art); this list is the
// metadata the picker shows and the server validates against. Safe to import anywhere.

export type ThemeTone = "dark" | "light";

export type Decor =
  | "contrib" | "dots" | "stars" | "terminal" | "confetti" | "swiss" | "brutal" | "blueprint" | "synth" | "aurora"
  | "chalk" | "candy" | "marquee" | "pitch" | "film" | "library" | "mandala" | "leaves" | "vinyl" | "none";

export type StageTheme = {
  id: string;
  group: "GitHub" | "Studio" | "Any club";
  name: string;
  note: string;
  tone: ThemeTone;
  /** Background, three round colors, text. Used for the picker swatches. */
  swatches: [string, string, string, string, string];
  decor: Decor;
};

export const STAGE_THEMES = [
  { id: "gh-dark", group: "GitHub", name: "GitHub Dark", note: "Default. Primer dark with the contribution graph", tone: "dark", swatches: ["#0d1117", "#3fb950", "#58a6ff", "#bc8cff", "#e6edf3"], decor: "contrib" },
  { id: "gh-light", group: "GitHub", name: "GitHub Light", note: "Bright rooms and washed-out projectors", tone: "light", swatches: ["#ffffff", "#1a7f37", "#0969da", "#8250df", "#1f2328"], decor: "contrib" },
  { id: "gh-dimmed", group: "GitHub", name: "GitHub Dimmed", note: "Softer dark for a dark hall", tone: "dark", swatches: ["#22272e", "#57ab5a", "#539bf5", "#e0823d", "#cdd9e5"], decor: "dots" },
  { id: "universe", group: "GitHub", name: "Universe Night", note: "Keynote stage, wide type, star field", tone: "dark", swatches: ["#000000", "#ff80c8", "#8b7bff", "#ffb35c", "#ffffff"], decor: "stars" },
  { id: "terminal", group: "GitHub", name: "Terminal", note: "gh CLI vibes, mono, scanlines", tone: "dark", swatches: ["#05080a", "#39d353", "#5ee0ff", "#f2cc60", "#b6f5c8"], decor: "terminal" },
  { id: "contrast", group: "GitHub", name: "High Contrast", note: "Most legible on weak projectors", tone: "dark", swatches: ["#000000", "#ffe14d", "#4dd7ff", "#ff8af0", "#ffffff"], decor: "none" },
  { id: "epoch", group: "Studio", name: "EPOCH Navy", note: "Navy, serif titles, confetti edges", tone: "dark", swatches: ["#1c1d45", "#8a3f97", "#f7941d", "#ffd23f", "#f4f2ff"], decor: "confetti" },
  { id: "swiss", group: "Studio", name: "Swiss Poster", note: "Grid, heavy type, one red", tone: "light", swatches: ["#fafafa", "#e3241b", "#111111", "#1f5eff", "#111111"], decor: "swiss" },
  { id: "brutal", group: "Studio", name: "Brutalist", note: "Loud yellow, hard shadows", tone: "light", swatches: ["#ffe600", "#ff5ca8", "#3d7bff", "#00c46a", "#000000"], decor: "brutal" },
  { id: "blueprint", group: "Studio", name: "Blueprint", note: "Engineering drawing", tone: "dark", swatches: ["#0b3a8c", "#ffd166", "#7ae7ff", "#ff8fa3", "#eaf2ff"], decor: "blueprint" },
  { id: "synth", group: "Studio", name: "Synthwave", note: "Neon sun, grid floor", tone: "dark", swatches: ["#14061f", "#ff3ea5", "#00e5ff", "#ffb000", "#fff2fb"], decor: "synth" },
  { id: "aurora", group: "Studio", name: "Aurora Glass", note: "Frosted panels over soft light", tone: "dark", swatches: ["#060a14", "#5eead4", "#a5b4fc", "#fda4af", "#f2f6ff"], decor: "aurora" },
  { id: "gameshow", group: "Any club", name: "Game Show", note: "Marquee lights, red velvet, gold", tone: "dark", swatches: ["#3a0710", "#ffc93c", "#4fd1c5", "#c792ea", "#fff6e0"], decor: "marquee" },
  { id: "stadium", group: "Any club", name: "Stadium", note: "Sports quiz, pitch lines, floodlights", tone: "dark", swatches: ["#07170f", "#ffb020", "#39d0ff", "#ff5d73", "#f1f7f2"], decor: "pitch" },
  { id: "cinema", group: "Any club", name: "Cinema", note: "Film club, film strip, gold", tone: "dark", swatches: ["#0a0a0a", "#e8c547", "#e5484d", "#8fb8ff", "#f5f1e6"], decor: "film" },
  { id: "library", group: "Any club", name: "Library", note: "Literary club, ink on paper", tone: "light", swatches: ["#f5f5f0", "#1f3a93", "#b3261e", "#2f6f4e", "#1b1b1f"], decor: "library" },
  { id: "festival", group: "Any club", name: "Festival", note: "Cultural fest, marigold and mandalas", tone: "dark", swatches: ["#2b0a33", "#ffb300", "#ff4f9a", "#18c3b0", "#fff4e6"], decor: "mandala" },
  { id: "botanical", group: "Any club", name: "Botanical", note: "Eco club, leaves, calm greens", tone: "dark", swatches: ["#102a20", "#e07a5f", "#f2cc8f", "#81b29a", "#eef3e8"], decor: "leaves" },
  { id: "vinyl", group: "Any club", name: "Vinyl", note: "Music club, record grooves", tone: "dark", swatches: ["#121212", "#ff4d2e", "#f5d547", "#5ad1c8", "#f6f1ea"], decor: "vinyl" },
  { id: "chalk", group: "Any club", name: "Chalkboard", note: "Classroom quiz, hand-drawn", tone: "dark", swatches: ["#23342c", "#ffe38a", "#9ad7ff", "#ffb3c7", "#f2f5ee"], decor: "chalk" },
  { id: "candy", group: "Any club", name: "Candy Pop", note: "Playful, round, pastel", tone: "light", swatches: ["#fff0f6", "#ff5fa2", "#7c5cff", "#00b89c", "#2a1744"], decor: "candy" },
] as const satisfies readonly StageTheme[];

export type ThemeId = (typeof STAGE_THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "gh-dark";
export const THEME_IDS = STAGE_THEMES.map((t) => t.id) as [ThemeId, ...ThemeId[]];

/** Falls back to the default for ids that were removed after an event picked them. */
export function themeById(id: string): StageTheme {
  return STAGE_THEMES.find((t) => t.id === id) ?? STAGE_THEMES[0];
}
