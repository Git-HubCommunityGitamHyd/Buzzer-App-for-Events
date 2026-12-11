import { z } from "zod";
import { handle, readBody } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import {
  adjustScore, endEvent, goLive, markAnswer, nextQuestion,
  resetQuestion, revealAnswer, setQuestionStatus, setRound, setStageView, undoLastMark,
} from "@/lib/game";
import { BuzzAttempt } from "@/lib/schemas";
import { STAGE_VIEWS } from "@/lib/types";

// Host and scorer controls for the open event. Staff and admins can use all of them.
// Opening, resuming and setting up events are admin-only and live under /api/admin.
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("live"), eventId: z.uuid() }),
  z.object({ action: z.literal("end"), eventId: z.uuid() }),
  z.object({ action: z.literal("round"), eventId: z.uuid(), fromRoundId: z.uuid().nullable(), questionId: z.uuid().nullable(), roundId: z.uuid() }),
  z.object({ action: z.literal("next"), eventId: z.uuid(), roundId: z.uuid(), questionId: z.uuid().nullable(), attempt: BuzzAttempt, open: z.boolean().default(true) }),
  z.object({ action: z.literal("status"), questionId: z.uuid(), attempt: BuzzAttempt, status: z.enum(["locked", "open", "closed"]) }),
  z.object({ action: z.literal("reset"), questionId: z.uuid(), attempt: BuzzAttempt, lastCallId: z.uuid().nullable(), undoPoints: z.boolean().default(false) }),
  z.object({ action: z.literal("mark"), buzzId: z.uuid(), attempt: BuzzAttempt, result: z.enum(["correct", "wrong"]) }),
  z.object({ action: z.literal("undo"), questionId: z.uuid(), callId: z.uuid() }),
  z.object({ action: z.literal("reveal"), questionId: z.uuid(), attempt: BuzzAttempt, revealed: z.boolean() }),
  z.object({ action: z.literal("stage"), eventId: z.uuid(), view: z.enum(STAGE_VIEWS) }),
  z.object({
    action: z.literal("adjust"), eventId: z.uuid(), roundId: z.uuid().nullable(), teamId: z.uuid(),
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
      case "round": return setRound(b.eventId, b.fromRoundId, b.questionId, b.roundId);
      case "next": return nextQuestion(b.eventId, b.roundId, b.questionId, b.attempt, b.open);
      case "status": return setQuestionStatus(b.status, b.questionId, b.attempt);
      case "reset": return resetQuestion(b.undoPoints, b.questionId, b.attempt, b.lastCallId);
      case "mark": return markAnswer(b.buzzId, b.attempt, b.result);
      case "undo": return undoLastMark(b.questionId, b.callId);
      case "reveal": return revealAnswer(b.questionId, b.attempt, b.revealed);
      case "stage": return setStageView(b.eventId, b.view);
      case "adjust": return adjustScore(b.eventId, b.roundId, b.teamId, b.points, b.note, me.role === "admin");
    }
  });
}
