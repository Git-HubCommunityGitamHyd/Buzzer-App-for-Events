// Validation rules shared by the admin create and edit endpoints.
import "server-only";
import { z } from "zod";
import { HttpError, UNIQUE_VIOLATION } from "./db";

export const TeamFields = {
  name: z.string().trim().min(1, "Team name is required.").max(40),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,24}$/, "Username: 3-24 letters, numbers, dot, dash or underscore."),
  password: z.string().min(4, "Password needs at least 4 characters.").max(64),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a color."),
};

const points = z.number().int().min(-1000).max(1000);
export const RoundFields = {
  name: z.string().trim().min(1, "Round name is required.").max(40),
  correctPoints: points,
  wrongPoints: points,
  stealPoints: points,
  stealWrongPoints: points,
};

export function rethrowUniqueUsername(err: unknown): never {
  if ((err as { code?: string }).code === UNIQUE_VIOLATION) throw new HttpError(409, "That username is taken.");
  throw err;
}
