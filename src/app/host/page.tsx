"use client";
// Host screen: runs next to the slides. Shows who buzzed first (and plays their sound),
// the buzz queue and the scoreboard, and drives the question flow. Keyboard: N next
// question, L lock/unlock, R reset.
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import {
  ArrowClockwise, ArrowRight, CaretLeft, LockSimple, LockSimpleOpen, Play, SpeakerHigh, SpeakerSlash, StopCircle, Gauge, ListChecks,
} from "@phosphor-icons/react";
import { BuzzQueue } from "@/components/BuzzQueue";
import { Leaderboard } from "@/components/Leaderboard";
import { answeringInfo, ScoringPanel } from "@/components/ScoringPanel";
import { StaffGate } from "@/components/StaffGate";
import { Button, buttonClass, ConnectionBadge, EmptyState, Field, Input, Spinner, TeamSwatch, useConfirm, useToast } from "@/components/ui";
import { useAction } from "@/hooks/useAction";
import { useGame } from "@/hooks/useGame";
import { playBuzzer, unlockAudio } from "@/lib/sounds";
import type { GameSnapshot, Me } from "@/lib/types";

const SOUND_KEY = "tt-host-sound";
const AUTO_OPEN_KEY = "tt-host-auto-open";

export default function HostPage() {
  return <StaffGate>{(me) => <Host me={me} />}</StaffGate>;
}

function Host({ me }: { me: Me }) {
  const { snapshot, connection } = useGame();
  const toast = useToast();
  const confirm = useConfirm();
  const { run, busy } = useAction(toast.show);
  // Host only renders client-side (after the staff check), so reading storage here is safe.
  const [soundOn, setSoundOn] = useState(() => readPref(SOUND_KEY) === "on");
  const [autoOpen, setAutoOpen] = useState(() => readPref(AUTO_OPEN_KEY) !== "off");

  useFirstBuzzSound(snapshot, soundOn);

  const q = snapshot?.question;
  const session = snapshot?.session;

  const next = () => run("next", { action: "next", open: autoOpen });
  const toggleLock = () => q && q.status !== "closed" && run("status", { action: "status", status: q.status === "open" ? "locked" : "open" });
  const reset = async () => {
    if (!q) return;
    const scored = q.buzzes.some((b) => b.result);
    const choice = await confirm.ask({
      title: `Reset buzzers for question ${q.number}?`,
      body: scored
        ? "Every buzz on this question is cleared and buzzers reopen. Points already given on this question can stay or be removed."
        : "Every buzz on this question is cleared and buzzers reopen.",
      actions: scored
        ? [{ id: "keep", label: "Keep points", variant: "secondary" }, { id: "undo", label: "Remove points", variant: "danger" }]
        : [{ id: "keep", label: "Reset" }],
    });
    if (choice) await run("reset", { action: "reset", undoPoints: choice === "undo" });
  };
  const end = async () => {
    const choice = await confirm.ask({
      title: "End this session?",
      body: "Buzzers close and teams see their final place. Final scores stay in the admin dashboard, and an admin can resume the session if needed.",
      actions: [{ id: "end", label: "End session", variant: "danger" }],
    });
    if (choice) await run("end", { action: "end" });
  };

  // Keyboard shortcuts for the person clicking through slides.
  const keys = useRef({ next, toggleLock, reset });
  useEffect(() => {
    keys.current = { next, toggleLock, reset };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement || document.querySelector("dialog[open]")) return;
      const k = e.key.toLowerCase();
      if (k === "n") void keys.current.next();
      if (k === "l") void keys.current.toggleLock();
      if (k === "r") void keys.current.reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
        <Link href="/staff" aria-label="Back" className="grid size-10 place-items-center rounded-full text-muted hover:bg-white/5 hover:text-fg"><CaretLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-muted">{snapshot?.eventName ?? "Host"}</p>
          <p className="truncate font-semibold leading-tight">{session?.name ?? "No session"}</p>
        </div>
        <ConnectionBadge connection={connection} />
        <Button
          variant="secondary" size="sm"
          onClick={() => {
            unlockAudio();
            const v = !soundOn;
            setSoundOn(v);
            try { localStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch {}
          }}
          aria-pressed={soundOn}
        >
          {soundOn ? <SpeakerHigh size={16} /> : <SpeakerSlash size={16} />} {soundOn ? "Sound on" : "Sound off"}
        </Button>
        <Link href="/scorer" className={buttonClass("ghost", "sm")}><ListChecks size={16} /> Scorer</Link>
        {me.role === "admin" ? <Link href="/admin" className={buttonClass("ghost", "sm")}><Gauge size={16} /> Admin</Link> : null}
      </header>

      {!snapshot ? (
        <div className="grid flex-1 place-items-center"><Spinner /></div>
      ) : !session ? (
        <NoSession run={run} busy={busy} />
      ) : (
        <div className="grid flex-1 gap-6 px-4 pb-6 sm:px-6 lg:grid-cols-[1fr_360px]">
          <main className="grid content-start gap-6">
            <RoundBar snapshot={snapshot} run={run} busy={busy} />
            {session.status === "lobby" ? (
              <Lobby snapshot={snapshot} run={run} busy={busy} />
            ) : (
              <>
                <Spotlight snapshot={snapshot} />
                <div className="flex flex-wrap gap-2">
                  <Button size="lg" onClick={next} busy={busy === "next"}>
                    {q ? "Next question" : "Start question 1"} <ArrowRight size={18} weight="bold" /> <Kbd>N</Kbd>
                  </Button>
                  <Button size="lg" variant="secondary" onClick={toggleLock} disabled={!q || q.status === "closed"} busy={busy === "status"}>
                    {q?.status === "open" ? <><LockSimple size={18} /> Lock buzzers</> : <><LockSimpleOpen size={18} /> Open buzzers</>} <Kbd>L</Kbd>
                  </Button>
                  <Button size="lg" variant="secondary" onClick={reset} disabled={!q} busy={busy === "reset"}>
                    <ArrowClockwise size={18} /> Reset <Kbd>R</Kbd>
                  </Button>
                  {q && q.status !== "closed" ? (
                    <Button size="lg" variant="ghost" onClick={() => run("status", { action: "status", status: "closed" })}>
                      Close question
                    </Button>
                  ) : null}
                </div>
                <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-muted">
                  <input
                    type="checkbox" checked={autoOpen} className="size-4 accent-[var(--color-accent)]"
                    onChange={(e) => {
                      setAutoOpen(e.target.checked);
                      try { localStorage.setItem(AUTO_OPEN_KEY, e.target.checked ? "on" : "off"); } catch {}
                    }}
                  />
                  Open buzzers as soon as the next question starts
                </label>
                {q?.buzzes.length ? (
                  <section className="panel grid gap-2 p-4">
                    <h2 className="px-1 text-sm font-medium text-muted">Buzz order</h2>
                    <BuzzQueue snapshot={snapshot} large />
                  </section>
                ) : null}
              </>
            )}
          </main>

          <aside className="grid content-start gap-4">
            {session.status === "live" ? (
              <section className="panel p-4">
                <ScoringPanel snapshot={snapshot} run={run} busy={busy} onScored={(t) => toast.show(t, "info")} />
              </section>
            ) : null}
            <section className="panel p-3">
              <h2 className="px-3 pb-2 pt-1 text-sm font-medium text-muted">Scoreboard</h2>
              <Leaderboard teams={snapshot.teams} showOnline />
            </section>
            <Button variant="danger" onClick={end} busy={busy === "end"} className="justify-self-start">
              <StopCircle size={18} /> End session
            </Button>
          </aside>
        </div>
      )}
      {confirm.node}
      {toast.node}
    </div>
  );
}

type Run = <T>(key: string, body: unknown) => Promise<T | null>;

function readPref(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function Kbd({ children }: { children: string }) {
  return <kbd className="ml-1 hidden rounded-md bg-black/20 px-1.5 py-0.5 font-mono text-xs opacity-70 lg:inline">{children}</kbd>;
}

/** Plays the first buzzer's chosen sound once per question. */
function useFirstBuzzSound(snapshot: GameSnapshot | null, enabled: boolean) {
  const played = useRef<string | null>(null);
  const q = snapshot?.question;
  const first = q?.buzzes[0];
  useEffect(() => {
    if (!q || !first) return;
    const key = `${q.id}:${first.id}`;
    if (played.current === key) return;
    const isFirstRender = played.current === null;
    played.current = key;
    if (!enabled || isFirstRender) return;
    const team = snapshot?.teams.find((t) => t.id === first.teamId);
    playBuzzer(team?.sound ?? "classic");
  }, [q, first, enabled, snapshot?.teams]);
}

function NoSession({ run, busy }: { run: Run; busy: string | null }) {
  const [name, setName] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run("create", { action: "create", name });
  };
  return (
    <div className="grid flex-1 place-items-center px-4">
      <form onSubmit={submit} className="panel grid w-full max-w-md gap-5 p-6">
        <div className="grid gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Start a session</h1>
          <p className="text-sm text-muted">Teams can join as soon as it exists. You go live when everyone is in.</p>
        </div>
        <Field label="Session name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="EPOCH 5 Finals" required />
        </Field>
        <Button type="submit" size="lg" busy={busy === "create"}>Open session</Button>
      </form>
    </div>
  );
}

function RoundBar({ snapshot, run, busy }: { snapshot: GameSnapshot; run: Run; busy: string | null }) {
  const current = snapshot.session?.round?.id;
  const q = snapshot.question;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex flex-wrap gap-1 rounded-2xl bg-surface p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
        {snapshot.rounds.map((r) => (
          <button
            key={r.id}
            disabled={!!busy}
            onClick={() => r.id !== current && run("round", { action: "round", roundId: r.id })}
            className={`h-10 rounded-xl px-4 text-sm font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96] ${
              r.id === current ? "bg-surface-2 text-fg shadow-[0_0_0_1px_rgb(255_255_255/0.08)]" : "text-muted hover:text-fg"
            }`}
          >
            {r.name}
          </button>
        ))}
      </div>
      {snapshot.session?.round ? (
        <p className="tnum font-mono text-sm text-muted">
          +{snapshot.session.round.correctPoints} / {snapshot.session.round.wrongPoints} / steal +{snapshot.session.round.stealPoints}
        </p>
      ) : (
        <p className="text-sm text-warn">Pick a round to start asking questions.</p>
      )}
      {q && q.status !== "closed" ? <QuestionState status={q.status} /> : null}
    </div>
  );
}

function QuestionState({ status }: { status: "open" | "locked" }) {
  return status === "open" ? (
    <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent"><LockSimpleOpen size={14} /> Buzzers open</span>
  ) : (
    <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1 text-sm font-medium text-muted"><LockSimple size={14} /> Locked</span>
  );
}

/** The big readout: who's answering, or what the buzzers are doing. */
function Spotlight({ snapshot }: { snapshot: GameSnapshot }) {
  const reduce = useReducedMotion();
  const q = snapshot.question;
  const info = answeringInfo(snapshot);
  const winner = q?.buzzes.find((b) => b.result === "correct");
  const winnerTeam = winner && snapshot.teams.find((t) => t.id === winner.teamId);

  let key: string;
  let content: React.ReactNode;
  if (!q) {
    key = "none";
    content = <Readout kicker="Ready when you are" title="Start the first question" />;
  } else if (info) {
    key = `ans-${info.buzz.id}`;
    content = (
      <Readout
        kicker={`Question ${q.number} · ${info.steal ? "Steal attempt" : "First to buzz"}`}
        title={info.team?.name ?? "Removed team"}
        color={info.team?.color}
      />
    );
  } else if (winnerTeam) {
    key = `win-${winner!.id}`;
    content = <Readout kicker={`Question ${q.number} · Answered correctly`} title={winnerTeam.name} color={winnerTeam.color} />;
  } else if (q.status === "closed") {
    key = `closed-${q.id}`;
    content = <Readout kicker={`Question ${q.number}`} title="Question closed" muted />;
  } else if (q.status === "locked") {
    key = `locked-${q.id}`;
    content = <Readout kicker={`Question ${q.number}`} title="Buzzers locked" muted />;
  } else {
    key = `open-${q.id}`;
    content = <Readout kicker={`Question ${q.number}`} title={q.buzzes.length ? "Waiting for the next buzz" : "Buzzers open"} muted />;
  }

  return (
    <section className="contrib-grid panel relative grid min-h-[min(42dvh,360px)] place-items-center overflow-hidden p-8 text-center">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={key}
          initial={reduce ? false : { opacity: 0, scale: 0.96, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
          transition={{ type: "spring", duration: 0.45, bounce: 0 }}
        >
          {content}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

function Readout({ kicker, title, color, muted }: { kicker: string; title: string; color?: string; muted?: boolean }) {
  return (
    <div className="grid justify-items-center gap-4">
      <p className="text-base font-medium text-muted">{kicker}</p>
      <p
        className={`max-w-[18ch] text-[clamp(2.5rem,7vw,6rem)] font-semibold leading-[1.02] tracking-tighter ${muted ? "text-fg/70" : ""}`}
        style={color ? { color } : undefined}
      >
        {title}
      </p>
    </div>
  );
}

function Lobby({ snapshot, run, busy }: { snapshot: GameSnapshot; run: Run; busy: string | null }) {
  const online = snapshot.teams.filter((t) => t.online).length;
  return (
    <section className="contrib-grid panel grid min-h-[min(50dvh,420px)] content-center justify-items-center gap-6 p-8 text-center">
      <p className="text-base font-medium text-muted">Teams joined</p>
      <p className="tnum text-[clamp(4rem,12vw,8rem)] font-semibold leading-none tracking-tighter">{snapshot.teams.length}</p>
      <p className="tnum text-sm text-muted">{online} online now</p>
      {snapshot.teams.length ? (
        <ul className="flex max-w-2xl flex-wrap justify-center gap-2">
          {snapshot.teams.map((t) => (
            <li key={t.id} className="rise inline-flex items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-sm">
              <TeamSwatch color={t.color} /> {t.name}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="Nobody yet" body="Teams sign in at the buzzer page and press Join." />
      )}
      <Button size="lg" onClick={() => run("live", { action: "live" })} busy={busy === "live"} disabled={!snapshot.session?.round}>
        <Play size={18} weight="fill" /> Go live
      </Button>
    </section>
  );
}
