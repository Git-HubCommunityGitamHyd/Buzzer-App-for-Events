"use client";
// Correct / Wrong / Undo for the team that is answering. Large on the scorer phone,
// compact on the host screen. Each call names the exact buzz it scores, so a double tap
// or a stale screen is rejected by the server instead of scoring twice.
import { ArrowCounterClockwise, Check, X } from "@phosphor-icons/react";
import type { GameSnapshot } from "@/lib/types";
import { signed } from "@/lib/client";
import { playCue } from "@/lib/sounds";
import { Button } from "./ui";

type Run = <T>(key: string, body: unknown) => Promise<T | null>;

export function answeringInfo(s: GameSnapshot) {
  const q = s.question;
  if (!q?.answeringBuzzId) return null;
  const idx = q.buzzes.findIndex((b) => b.id === q.answeringBuzzId);
  const buzz = q.buzzes[idx];
  const team = s.teams.find((t) => t.id === buzz.teamId);
  const steal = q.buzzes.slice(0, idx).some((b) => b.result === "wrong");
  const r = s.event?.round;
  return {
    buzz, team, steal,
    correct: r ? (steal ? r.stealPoints : r.correctPoints) : 0,
    wrong: r ? (steal ? r.stealWrongPoints : r.wrongPoints) : 0,
  };
}

export function ScoringPanel({
  snapshot, run, busy, large = false, onScored,
}: {
  snapshot: GameSnapshot;
  run: Run;
  busy: string | null;
  large?: boolean;
  onScored?: (text: string) => void;
}) {
  const info = answeringInfo(snapshot);
  const q = snapshot.question;
  const lastScored = q?.buzzes.findLast((b) => b.result);

  const mark = async (result: "correct" | "wrong") => {
    if (!info) return;
    const ok = await run("mark", { action: "mark", buzzId: info.buzz.id, result });
    if (ok) {
      playCue(result);
      const pts = result === "correct" ? info.correct : info.wrong;
      onScored?.(`${info.team?.name ?? "Team"}: ${result === "correct" ? "correct" : "wrong"}, ${signed(pts)}`);
    }
  };

  const undo = async () => {
    if (!q || !lastScored) return;
    const ok = await run("undo", { action: "undo", questionId: q.id, buzzId: lastScored.id });
    if (ok) onScored?.("Last call undone");
  };

  const h = large ? "h-[min(28dvh,200px)] text-2xl rounded-[24px]" : "h-14 text-base rounded-2xl";

  return (
    <div className="grid gap-3">
      {info ? (
        <div className={`grid gap-1 ${large ? "text-center" : ""}`}>
          <p className="text-sm font-medium text-muted">{info.steal ? "Steal attempt" : "Answering now"}</p>
          <p className={`${large ? "text-4xl" : "text-2xl"} truncate font-semibold tracking-tight`} style={{ color: info.team?.color }}>
            {info.team?.name ?? "Removed team"}
          </p>
        </div>
      ) : (
        <p className={`text-muted ${large ? "py-6 text-center text-lg" : "text-sm"}`}>
          {!q ? "No question yet." : q.status === "closed" ? "Question closed." : q.buzzes.length ? "Waiting for the next team to buzz." : "Waiting for a buzz."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <button
          disabled={!info || !!busy}
          onClick={() => mark("wrong")}
          className={`${h} grid place-content-center justify-items-center gap-1.5 bg-danger-soft font-semibold text-danger shadow-[inset_0_0_0_1px_rgb(248_81_73/0.35)] transition-[scale,opacity,background-color] duration-150 hover:bg-[#f8514930] active:scale-[0.96] disabled:opacity-35`}
        >
          <span className="flex items-center gap-2"><X weight="bold" /> Wrong</span>
          {info ? <span className="tnum font-mono text-sm opacity-80">{signed(info.wrong)}</span> : null}
        </button>
        <button
          disabled={!info || !!busy}
          onClick={() => mark("correct")}
          className={`${h} grid place-content-center justify-items-center gap-1.5 bg-accent font-semibold text-[#04110a] shadow-[inset_0_1px_0_rgb(255_255_255/0.25)] transition-[scale,opacity,background-color] duration-150 hover:bg-[#4ac95b] active:scale-[0.96] disabled:opacity-35`}
        >
          <span className="flex items-center gap-2"><Check weight="bold" /> Correct</span>
          {info ? <span className="tnum font-mono text-sm opacity-80">{signed(info.correct)}</span> : null}
        </button>
      </div>
      <Button variant="ghost" size="sm" onClick={undo} disabled={!lastScored} busy={busy === "undo"} className="justify-self-center">
        <ArrowCounterClockwise size={16} /> Undo last call
      </Button>
    </div>
  );
}
