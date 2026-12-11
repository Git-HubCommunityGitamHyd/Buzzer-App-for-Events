import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { buzz, setTeamSound, teamFinalStanding } from "@/lib/game";
import { BuzzAttempt } from "@/lib/schemas";
import { BUZZER_SOUNDS } from "@/lib/types";

const soundIds = BUZZER_SOUNDS.map((s) => s.id) as [string, ...string[]];

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("buzz"), questionId: z.uuid(), attempt: BuzzAttempt }),
  z.object({ action: z.literal("sound"), sound: z.enum(soundIds) }),
]);

export async function GET() {
  return handle(async () => {
    const me = await requireRole("team");
    return { finalStanding: await teamFinalStanding(me.teamId!) };
  }, { write: false });
}

export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireRole("team");
    const body = await readBody(req, Body);
    const teamId = me.teamId!;
    switch (body.action) {
      case "buzz": return buzz(teamId, body.questionId, body.attempt);
      case "sound": return setTeamSound(teamId, body.sound);
    }
  });
}
