import { handle } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { eventResults, getEvent } from "@/lib/events";

export async function GET(_req: Request, ctx: RouteContext<"/api/admin/events/[id]/results">) {
  return handle(async () => {
    await requireRole("staff");
    const { id } = await ctx.params;
    const [event, results] = await Promise.all([getEvent(id), eventResults(id)]);
    return { event, ...results };
  }, { write: false });
}
