"use client";
// Scorer phone: who's answering, and big Correct / Wrong buttons.
import Link from "next/link";
import { CaretLeft } from "@phosphor-icons/react";
import { BuzzQueue } from "@/components/BuzzQueue";
import { Leaderboard } from "@/components/Leaderboard";
import { PromptOptions } from "@/components/PromptOptions";
import { ScoringPanel } from "@/components/ScoringPanel";
import { StaffGate } from "@/components/StaffGate";
import { ConnectionBadge, EmptyState, Spinner, useToast } from "@/components/ui";
import { useAction } from "@/hooks/useAction";
import { useGame } from "@/hooks/useGame";

export default function ScorerPage() {
  return <StaffGate>{() => <Scorer />}</StaffGate>;
}

function Scorer() {
  const { snapshot, connection } = useGame();
  const toast = useToast();
  const { run, busy } = useAction(toast.show);

  const q = snapshot?.question;
  const event = snapshot?.event;
  const live = event?.status === "live";
  const prompt = snapshot?.staff?.prompt;

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col gap-5 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-2 py-1">
        <Link href="/staff" aria-label="Back" className="grid size-10 place-items-center rounded-full text-muted hover:bg-white/5 hover:text-fg"><CaretLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-muted">{event?.round?.name ?? "Scorer"}</p>
          <p className="font-semibold leading-tight">{q ? `Question ${q.number}` : event?.name ?? "No event open"}</p>
        </div>
        <ConnectionBadge connection={connection} />
      </header>

      {!snapshot ? (
        <div className="grid flex-1 place-items-center">
          {connection === "signed-out" ? <Link href="/staff" className="text-accent">Sign in again</Link> : <Spinner />}
        </div>
      ) : !live ? (
        <EmptyState title={event ? "Waiting for the host to go live" : "No event is open"} body="This screen wakes up as soon as the first question starts." />
      ) : (
        <>
          {q && prompt ? (
            <section className="panel grid gap-2 p-4">
              <p className="text-sm text-pretty text-muted">{prompt.text}</p>
              {prompt.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- private, staff-only picture
                <img src={`/api/images/${prompt.image}`} alt="Question picture" className="max-h-72 max-w-full justify-self-start rounded-xl object-contain" />
              ) : null}
              {prompt.options.length ? (
                <PromptOptions prompt={prompt} reveal />
              ) : prompt.answer ? (
                <p className="text-lg font-semibold text-accent">{prompt.answer}</p>
              ) : null}
            </section>
          ) : null}
          <section className="panel p-4">
            <ScoringPanel snapshot={snapshot} run={run} busy={busy} large onScored={(t) => toast.show(t, "info")} />
          </section>
          {q?.buzzes.length ? (
            <section className="grid gap-2">
              <h2 className="px-1 text-sm font-medium text-muted">Buzz order</h2>
              <BuzzQueue snapshot={snapshot} />
            </section>
          ) : null}
          <section className="grid gap-2">
            <h2 className="px-1 text-sm font-medium text-muted">Scores</h2>
            <Leaderboard teams={snapshot.teams} dense />
          </section>
        </>
      )}
      {toast.node}
    </div>
  );
}
