import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import {
  adjustScore, endEvent, goLive, markAnswer, nextQuestion,
  resetQuestion, setQuestionStatus, setRound, undoLastMark,
} from "@/lib/game";

// Host and scorer controls for the open event. Staff and admins can use all of them.
// Opening, resuming and setting up events are admin-only and live under /api/admin.
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("live"), eventId: z.uuid() }),
  z.object({ action: z.literal("end"), eventId: z.uuid() }),
  z.object({ action: z.literal("round"), roundId: z.uuid() }),
  z.object({ action: z.literal("next"), eventId: z.uuid(), open: z.boolean().default(true) }),
  z.object({ action: z.literal("status"), questionId: z.uuid(), status: z.enum(["locked", "open", "closed"]) }),
  z.object({ action: z.literal("reset"), questionId: z.uuid(), undoPoints: z.boolean().default(false) }),
  z.object({ action: z.literal("mark"), buzzId: z.uuid(), result: z.enum(["correct", "wrong"]) }),
  z.object({ action: z.literal("undo"), questionId: z.uuid() }),
  z.object({
    action: z.literal("adjust"), eventId: z.uuid(), teamId: z.uuid(),
    points: z.number().int().min(-1000).max(1000).refine((n) => n !== 0, "Points can't be zero."),
    note: z.string().trim().max(120).default(""),
  }),
]);

export async function POST(req: Request) {
  return handle(async () => {
    const me = await requireRole("staff");
    const b = await readBody(req, Body);
    switch (b.action) {
      case "live": return goLive(b.eventId);
      case "end": return endEvent(b.eventId);
      case "round": return setRound(b.roundId);
      case "next": return nextQuestion(b.eventId, b.open);
      case "status": return setQuestionStatus(b.status, b.questionId);
      case "reset": return resetQuestion(b.undoPoints, b.questionId);
      case "mark": return markAnswer(b.buzzId, b.result);
      case "undo": return undoLastMark(b.questionId);
      case "adjust": return adjustScore(b.eventId, b.teamId, b.points, b.note, me.role === "admin");
    }
  });
}
