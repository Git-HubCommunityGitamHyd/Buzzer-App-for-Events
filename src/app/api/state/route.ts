import { handle } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { buildSnapshot } from "@/lib/game";

/** One-off snapshot. Screens use it as a fallback when the live stream can't connect. */
export async function GET() {
  return handle(async () => {
    await requireRole("team", "staff");
    return buildSnapshot();
  }, { write: false });
}
