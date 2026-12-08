import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import {
  adjustScore, createSession, endSession, goLive, markAnswer, nextQuestion,
  resetQuestion, resumeSession, setQuestionStatus, setRound, undoLastMark,
} from "@/lib/game";

// Host and scorer controls. Staff and admins can use all of them.
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(1, "Give the session a name.").max(80) }),
  z.object({ action: z.literal("live") }),
  z.object({ action: z.literal("end") }),
  z.object({ action: z.literal("resume"), sessionId: z.uuid() }),
  z.object({ action: z.literal("round"), roundId: z.uuid() }),
  z.object({ action: z.literal("next"), open: z.boolean().default(true) }),
  z.object({ action: z.literal("status"), status: z.enum(["locked", "open", "closed"]) }),
  z.object({ action: z.literal("reset"), undoPoints: z.boolean().default(false) }),
  z.object({ action: z.literal("mark"), buzzId: z.uuid(), result: z.enum(["correct", "wrong"]) }),
  z.object({ action: z.literal("undo") }),
  z.object({
    action: z.literal("adjust"), sessionId: z.uuid(), teamId: z.uuid(),
    points: z.number().int().min(-1000).max(1000).refine((n) => n !== 0, "Points can't be zero."),
    note: z.string().trim().max(120).default(""),
  }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    await requireRole("staff");
    const b = await readBody(req, Body);
    switch (b.action) {
      case "create": return { id: await createSession(b.name) };
      case "live": return goLive();
      case "end": return endSession();
      case "resume": return resumeSession(b.sessionId);
      case "round": return setRound(b.roundId);
      case "next": return nextQuestion(b.open);
      case "status": return setQuestionStatus(b.status);
      case "reset": return resetQuestion(b.undoPoints);
      case "mark": return markAnswer(b.buzzId, b.result);
      case "undo": return undoLastMark();
      case "adjust": return adjustScore(b.sessionId, b.teamId, b.points, b.note);
    }
  });
}
