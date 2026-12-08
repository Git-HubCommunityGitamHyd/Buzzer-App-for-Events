import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { tx } from "@/lib/db";
import { getSettings } from "@/lib/settings";

const Patch = z.object({
  eventName: z.string().trim().min(1).max(60),
  tagline: z.string().trim().max(140),
  eventDate: z.string().trim().max(60),
  venue: z.string().trim().max(80),
  showLeaderboardToTeams: z.boolean(),
}).partial();

export async function GET() {
  return handle(async () => {
    await requireRole("admin");
    return getSettings();
  }, { write: false });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    await requireRole("admin");
    const p = await readBody(req, Patch);
    await tx((c) => c.query(
      `update app_state set event_name = coalesce($1, event_name), tagline = coalesce($2, tagline),
              event_date = coalesce($3, event_date), venue = coalesce($4, venue),
              show_leaderboard_to_teams = coalesce($5, show_leaderboard_to_teams)
        where id = 1`,
      [p.eventName ?? null, p.tagline ?? null, p.eventDate ?? null, p.venue ?? null, p.showLeaderboardToTeams ?? null],
    ));
  });
}
