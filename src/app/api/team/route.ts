import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { buzz, joinSession, setTeamSound } from "@/lib/game";
import { BUZZER_SOUNDS } from "@/lib/types";

const soundIds = BUZZER_SOUNDS.map((s) => s.id) as [string, ...string[]];

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join") }),
  z.object({ action: z.literal("buzz"), questionId: z.uuid() }),
  z.object({ action: z.literal("sound"), sound: z.enum(soundIds) }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireRole("team");
    const body = await readBody(req, Body);
    const teamId = me.teamId!;
    switch (body.action) {
      case "join": return joinSession(teamId);
      case "buzz": return buzz(teamId, body.questionId);
      case "sound": return setTeamSound(teamId, body.sound);
    }
  });
}
