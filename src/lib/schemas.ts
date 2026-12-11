// Validation rules shared by the admin endpoints.
import "server-only";
import { z } from "zod";
import { HttpError, isUniqueViolation } from "./db";
import { THEME_IDS } from "./themes";
import { MAX_OPTIONS, MIN_OPTIONS } from "./types";

export const TeamFields = {
  name: z.string().trim().min(1, "Team name is required.").max(40),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,24}$/, "Username: 3-24 letters, numbers, dot, dash or underscore."),
  password: z.string().min(4, "Password needs at least 4 characters.").max(64),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a color."),
  members: z.array(z.string().trim().min(1).max(60)).max(12, "Up to 12 members per team."),
};

const points = z.number().int().min(-1000).max(1000);
export const RoundFields = {
  name: z.string().trim().min(1, "Round name is required.").max(40),
  correctPoints: points,
  wrongPoints: points,
  stealPoints: points,
  stealWrongPoints: points,
};

export const EventFields = {
  name: z.string().trim().min(1, "Event name is required.").max(60),
  tagline: z.string().trim().max(140),
  eventDate: z.string().trim().max(60),
  venue: z.string().trim().max(80),
  showLeaderboard: z.boolean(),
  theme: z.enum(THEME_IDS, "Pick a theme from the list."),
};

/** Uploaded pictures are addressed by the SHA-256 of their bytes. */
export const ImageId = z.string().regex(/^[0-9a-f]{64}$/, "Unknown picture.");
export const BuzzAttempt = z.string().max(24).regex(/^\d+(?:\.\d+)?$/).nullable();

export const PromptFields = z
  .object({
    text: z.string().trim().min(1, "Question text can't be empty.").max(2000),
    answer: z.string().trim().max(500).default(""),
    options: z.array(z.string().trim().min(1, "Options can't be empty.").max(200)).max(MAX_OPTIONS, `Up to ${MAX_OPTIONS} options per question.`).default([]),
    image: ImageId.nullable().default(null),
  })
  .refine((p) => p.options.length === 0 || p.options.length >= MIN_OPTIONS, `Multiple choice needs at least ${MIN_OPTIONS} options.`)
  .refine((p) => new Set(p.options.map((o) => o.toLowerCase())).size === p.options.length, "Options must be different from each other.")
  .refine((p) => p.options.length === 0 || p.options.includes(p.answer), "Mark which option is correct.");

const MAX_PROMPTS = 200;
export const PromptRevision = z.string().regex(/^[0-9a-f]{64}$/);
export const RoundPrompts = z.array(PromptFields).max(MAX_PROMPTS);

/** Maps a unique violation on teams to a readable message. */
export function rethrowTeamConflict(err: unknown): never {
  if (isUniqueViolation(err)) {
    const c = (err as { constraint?: string }).constraint ?? "";
    throw new HttpError(409, c === "teams_event_name" ? "Another team in this event has that name." : "That username is taken in this event.");
  }
  throw err;
}
