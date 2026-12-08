// Validation rules shared by the admin endpoints.
import "server-only";
import { z } from "zod";
import { HttpError, isUniqueViolation } from "./db";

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
};

export const PromptFields = z.object({
  text: z.string().trim().min(1, "Question text can't be empty.").max(2000),
  answer: z.string().trim().max(500).default(""),
});

/** Maps a unique violation on teams to a readable message. */
export function rethrowTeamConflict(err: unknown): never {
  if (isUniqueViolation(err)) {
    const c = (err as { constraint?: string }).constraint ?? "";
    throw new HttpError(409, c === "teams_event_name" ? "Another team in this event has that name." : "That username is taken in this event.");
  }
  throw err;
}
