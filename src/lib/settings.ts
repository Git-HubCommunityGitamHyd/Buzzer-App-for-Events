// Event copy shown on the public page and in the admin settings form.
import "server-only";
import { db } from "./db";

export type EventSettings = {
  eventName: string;
  tagline: string;
  eventDate: string;
  venue: string;
  showLeaderboardToTeams: boolean;
};

export async function getSettings(): Promise<EventSettings> {
  const { rows } = await db().query(
    `select event_name as "eventName", tagline, event_date as "eventDate", venue,
            show_leaderboard_to_teams as "showLeaderboardToTeams"
       from app_state where id = 1`,
  );
  return rows[0];
}
