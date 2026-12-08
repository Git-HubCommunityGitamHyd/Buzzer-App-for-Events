import { handle } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { buildSnapshot, heartbeat, teamView } from "@/lib/game";

/** One-off snapshot. Screens use it as a fallback when the live stream can't connect. */
export async function GET() {
  return handle(async () => {
    const me = await requireRole("team", "staff");
    if (me.teamId) await heartbeat(me.teamId);
    const snap = await buildSnapshot();
    return me.role === "team" ? teamView(snap.team, me.eventId, me.teamId) : snap.staff;
  }, { write: false });
}
