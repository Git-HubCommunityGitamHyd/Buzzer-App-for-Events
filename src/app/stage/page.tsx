"use client";
// Projector screen. Open it on the laptop's second display (the projector), press F for full
// screen, and it follows the game: welcome and QR during check-in, round cards, questions with
// the buzz moments, the host's leaderboard slide, and the podium after the event ends.
// The host drives it from the host screen; nothing here needs a click.
import { useEffect, useState } from "react";
import { FitStage } from "@/components/stage/Stage";
import { StaffGate } from "@/components/StaffGate";
import { Spinner } from "@/components/ui";
import { useGame } from "@/hooks/useGame";
import { stageModel } from "@/lib/stage";

/** Hide the pointer and the hint after this long without moving the mouse. */
const IDLE_MS = 2500;

export default function StagePage() {
  return <StaffGate>{() => <StageScreen />}</StaffGate>;
}

function StageScreen() {
  const { snapshot, connection } = useGame();
  const idle = useIdle(IDLE_MS);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen().catch(() => {});
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!snapshot) {
    return <div className="grid min-h-dvh place-items-center bg-black text-muted">
      {connection === "signed-out" ? "Signed out. Reload to sign in." : <Spinner />}
    </div>;
  }
  const model = stageModel(snapshot, `${window.location.origin}/play`);
  return (
    <main className={`fixed inset-0 bg-black ${idle ? "cursor-none" : ""}`}>
      <FitStage model={model} className="size-full" />
      {connection !== "live" ? (
        <p className="absolute top-3 right-3 rounded-full bg-black/70 px-3 py-1 text-xs text-muted">
          {connection === "fallback" ? "Reconnecting" : connection === "signed-out" ? "Signed out" : "Connecting"}
        </p>
      ) : null}
      <p
        className={`absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1.5 text-xs text-white/70 transition-opacity duration-300 ${idle ? "opacity-0" : ""}`}
      >
        Press F for full screen. The host screen controls what shows here.
      </p>
    </main>
  );
}

/** True once the mouse has been still for `ms`. */
function useIdle(ms: number) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), ms);
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), ms);
    };
    window.addEventListener("mousemove", wake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", wake);
    };
  }, [ms]);
  return idle;
}
