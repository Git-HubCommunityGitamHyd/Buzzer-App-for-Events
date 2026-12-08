import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createEvent, listEvents } from "@/lib/events";
import { EventFields } from "@/lib/schemas";

export async function GET() {
  return handle(async () => {
    await requireRole("admin");
    return { events: await listEvents() };
  }, { write: false });
}

const Body = z.object({ name: EventFields.name, copyRoundsFrom: z.uuid().optional() });

export async function POST(req: Request) {
  return handle(async () => {
    await requireRole("admin");
    return { id: await createEvent(await readBody(req, Body)) };
  });
}
