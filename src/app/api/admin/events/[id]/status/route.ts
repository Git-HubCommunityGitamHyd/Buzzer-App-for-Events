import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { closeToDraft, openEvent, resumeEvent } from "@/lib/game";

// Admin-only lifecycle moves. Going live and ending are host controls in /api/game.
const Body = z.object({ to: z.enum(["open", "draft", "resume"]) });

export async function POST(req: Request, ctx: RouteContext<"/api/admin/events/[id]/status">) {
  return handle(async () => {
    await requireRole("admin");
    const { id } = await ctx.params;
    const { to } = await readBody(req, Body);
    if (to === "open") return openEvent(id);
    if (to === "draft") return closeToDraft(id);
    return resumeEvent(id);
  });
}
