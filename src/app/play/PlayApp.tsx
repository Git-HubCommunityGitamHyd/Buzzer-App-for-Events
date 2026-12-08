"use client";
// Team screen: sign in, join the session, and buzz. Mobile-first; on wide screens the
// leaderboard sits beside the buzzer.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { GearSix, Ranking, SignOut, SpeakerHigh, Vibrate } from "@phosphor-icons/react";
import { BuzzerButton, type BuzzerLook } from "@/components/BuzzerButton";
import { Leaderboard, rankOf } from "@/components/Leaderboard";
import { Sheet } from "@/components/Sheet";
import { Button, ConnectionBadge, Field, Input, Logo, Spinner, TeamSwatch, useToast } from "@/components/ui";
import { useGame } from "@/hooks/useGame";
import { useMe } from "@/hooks/useMe";
import { api, ApiError, ordinal, signed } from "@/lib/client";
import { playBuzzer, playCue, unlockAudio } from "@/lib/sounds";
import { BUZZER_SOUNDS, type GameSnapshot, type Me } from "@/lib/types";

const HAPTICS_KEY = "tt-haptics";

export function PlayApp() {
  const { me, setMe, signOut, loading } = useMe();

  if (loading) {
    return <div className="grid min-h-dvh place-items-center text-muted"><Spinner /></div>;
  }
  if (me?.role !== "team") return <TeamLogin onSignedIn={setMe} />;
  return <TeamScreen me={me} onSignOut={signOut} />;
}

function TeamLogin({ onSignedIn }: { onSignedIn: (me: Me) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setBusy(true);
    setError("");
    try {
      onSignedIn(await api<Me>("/api/auth/team", { username, password }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't sign in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="contrib-grid grid min-h-dvh place-items-center px-4 py-10">
      <div className="grid w-full max-w-sm gap-8">
        <div className="rise flex justify-center"><Logo size={40} /></div>
        <form onSubmit={submit} className="panel rise grid gap-5 p-6" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="grid gap-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Team sign in</h1>
            <p className="text-sm text-muted">Use the username and password the organisers gave your team.</p>
          </div>
          <Field label="Username">
            <Input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required />
          </Field>
          <Field label="Password" error={error || undefined}>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <Button type="submit" size="lg" busy={busy}>Sign in</Button>
        </form>
      </div>
    </main>
  );
}

type Status = { look: BuzzerLook; label: string; sub?: string; canBuzz: boolean };

/** Works out what the buzzer should show from the live snapshot. */
function buzzerStatus(s: GameSnapshot, teamId: string, pendingFor: string | null): Status {
  const q = s.question;
  if (s.session?.status !== "live") return { look: "idle", label: "Wait", sub: "The host will start soon", canBuzz: false };
  if (!q) return { look: "idle", label: "Ready?", sub: "Waiting for the first question", canBuzz: false };

  const mine = q.buzzes.findIndex((b) => b.teamId === teamId);
  if (mine === -1) {
    if (pendingFor === q.id) return { look: "pressed", label: "Sent", sub: "Checking your spot", canBuzz: false };
    if (q.status === "open") return { look: "ready", label: "Buzz", sub: "Tap the moment you know it", canBuzz: true };
    if (q.status === "locked") return { look: "idle", label: "Locked", sub: "Buzzers open soon", canBuzz: false };
    return { look: "idle", label: "Closed", sub: "Wait for the next question", canBuzz: false };
  }

  const buzz = q.buzzes[mine];
  const round = s.session.round;
  const isSteal = q.buzzes.slice(0, mine).some((b) => b.result === "wrong");
  if (buzz.result === "correct") {
    const pts = round ? (isSteal ? round.stealPoints : round.correctPoints) : 0;
    return { look: "correct", label: "Correct", sub: `${signed(pts)} points`, canBuzz: false };
  }
  if (buzz.result === "wrong") {
    const pts = round ? (isSteal ? round.stealWrongPoints : round.wrongPoints) : 0;
    return { look: "wrong", label: "Wrong", sub: pts ? `${signed(pts)} points` : "No penalty on a steal", canBuzz: false };
  }
  if (q.answeringBuzzId === buzz.id) return { look: "answering", label: "Answer", sub: "It's your turn", canBuzz: false };
  if (q.status === "closed") return { look: "idle", label: ordinal(mine + 1), sub: "Question closed", canBuzz: false };
  const gap = buzz.gapMs > 0 ? `${(buzz.gapMs / 1000).toFixed(2)}s behind` : "";
  return { look: "pressed", label: ordinal(mine + 1), sub: gap || "In the queue", canBuzz: false };
}

function TeamScreen({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const teamId = me.teamId!;
  const { snapshot, connection } = useGame();
  const toast = useToast();
  const [pendingFor, setPendingFor] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  // TeamScreen only renders client-side (after the sign-in check), so storage is readable here.
  const [haptics, setHaptics] = useState(() => {
    try { return localStorage.getItem(HAPTICS_KEY) !== "off"; } catch { return true; }
  });
  const [lastScore, setLastScore] = useState<{ score: number; rank: number | null; total: number } | null>(null);
  const lastResult = useRef<string | null>(null);

  useEffect(() => {
    if (connection === "signed-out") onSignOut();
  }, [connection, onSignOut]);

  const myTeam = snapshot?.teams.find((t) => t.id === teamId);
  const joined = !!myTeam;
  // Remember our last standing so the wrap-up screen can show it after the session ends.
  if (myTeam && snapshot) {
    const rank = rankOf(snapshot.teams, teamId);
    if (lastScore?.score !== myTeam.score || lastScore.rank !== rank || lastScore.total !== snapshot.teams.length) {
      setLastScore({ score: myTeam.score, rank, total: snapshot.teams.length });
    }
  }

  // Keep the screen awake while playing so the buzzer is always one tap away.
  useWakeLock(joined);

  // Play a cue when the scorer calls our answer.
  const myBuzz = snapshot?.question?.buzzes.find((b) => b.teamId === teamId);
  useEffect(() => {
    if (!myBuzz?.result) return;
    const key = `${myBuzz.id}:${myBuzz.result}`;
    if (lastResult.current === key) return;
    lastResult.current = key;
    playCue(myBuzz.result);
    if (haptics) navigator.vibrate?.(myBuzz.result === "correct" ? [30, 40, 30] : 120);
  }, [myBuzz?.id, myBuzz?.result, haptics]);

  const sound = myTeam?.sound ?? "classic";

  const onBuzz = async () => {
    const q = snapshot?.question;
    if (!q) return;
    unlockAudio();
    playBuzzer(sound);
    if (haptics) navigator.vibrate?.(40);
    setPendingFor(q.id);
    try {
      const res = await api<{ ok: true; position: number } | { ok: false; reason: string }>("/api/team", { action: "buzz", questionId: q.id });
      if (!res.ok) {
        const msg: Record<string, string> = {
          locked: "Buzzers are locked right now.",
          stale: "That question just ended.",
          "not-live": "The session isn't live.",
        };
        if (msg[res.reason]) toast.show(msg[res.reason], "info");
      }
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "Buzz didn't go through. Try again.");
    } finally {
      // The next snapshot shows our real position; drop the optimistic state shortly after.
      setTimeout(() => setPendingFor((p) => (p === q.id ? null : p)), 1500);
    }
  };

  const join = async () => {
    unlockAudio();
    setJoining(true);
    try {
      await api("/api/team", { action: "join" });
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "Couldn't join.");
    } finally {
      setJoining(false);
    }
  };

  const showBoard = !!snapshot?.showLeaderboardToTeams;
  const rank = snapshot ? rankOf(snapshot.teams, teamId) : null;

  let body: React.ReactNode;
  if (!snapshot) {
    body = <div className="grid flex-1 place-items-center"><Spinner /></div>;
  } else if (!snapshot.session) {
    body = <SessionOver last={lastScore} />;
  } else if (!joined) {
    body = (
      <div className="grid flex-1 place-content-center justify-items-center gap-6 text-center">
        <div className="grid gap-2">
          <p className="text-sm text-accent">{snapshot.session.name}</p>
          <h1 className="text-3xl font-semibold tracking-tight">You&apos;re in, {me.teamName}</h1>
          <p className="max-w-xs text-muted">Join the session so the host can see your team. You&apos;ll get the buzzer straight after.</p>
        </div>
        <Button size="lg" onClick={join} busy={joining} className="min-w-48">Join session</Button>
      </div>
    );
  } else {
    const st = buzzerStatus(snapshot, teamId, pendingFor);
    const q = snapshot.question;
    body = (
      <div className="grid flex-1 content-center justify-items-center gap-8 py-6">
        <div className="grid justify-items-center gap-1 text-center">
          <p className="text-sm font-medium text-muted">{snapshot.session.round?.name ?? "No round selected"}</p>
          <p className="text-xl font-semibold">{q ? `Question ${q.number}` : snapshot.session.name}</p>
        </div>
        <BuzzerButton look={st.look} label={st.label} sublabel={st.sub} onBuzz={st.canBuzz ? onBuzz : undefined} />
        <p className="tnum h-5 text-sm text-muted">
          {q && q.buzzes.length ? `${q.buzzes.length} ${q.buzzes.length === 1 ? "team has" : "teams have"} buzzed` : ""}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
      <header className="flex items-center gap-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <TeamSwatch color={myTeam?.color ?? "#3fb950"} size={14} />
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{me.teamName}</p>
            <p className="tnum text-sm leading-tight text-muted">
              {myTeam ? `${myTeam.score} pts` : "Not joined"}
              {myTeam && showBoard && rank ? `, ${ordinal(rank)} of ${snapshot!.teams.length}` : ""}
            </p>
          </div>
        </div>
        <ConnectionBadge connection={connection} />
        {showBoard && joined ? (
          <button onClick={() => setBoardOpen(true)} aria-label="Scores" className="grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-white/5 hover:text-fg lg:hidden">
            <Ranking size={20} />
          </button>
        ) : null}
        <button onClick={() => setSettingsOpen(true)} aria-label="Settings" className="grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-white/5 hover:text-fg">
          <GearSix size={20} />
        </button>
      </header>

      <div className="flex flex-1 gap-8">
        <main className="flex flex-1 flex-col">{body}</main>
        {showBoard && joined && snapshot ? (
          <aside className="panel hidden w-80 self-center p-4 lg:block">
            <h2 className="px-3 pb-2 text-sm font-medium text-muted">Leaderboard</h2>
            <Leaderboard teams={snapshot.teams} highlightId={teamId} />
          </aside>
        ) : null}
      </div>

      <Sheet open={boardOpen} onClose={() => setBoardOpen(false)} title="Leaderboard">
        {snapshot ? <Leaderboard teams={snapshot.teams} highlightId={teamId} /> : null}
      </Sheet>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Settings">
        <SoundPicker key={sound} current={sound} onError={(m) => toast.show(m)} />
        <button
          onClick={() => {
            const next = !haptics;
            setHaptics(next);
            try { localStorage.setItem(HAPTICS_KEY, next ? "on" : "off"); } catch {}
            if (next) navigator.vibrate?.(30);
          }}
          className="flex h-12 items-center justify-between rounded-xl bg-bg px-4 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
        >
          <span className="flex items-center gap-2.5"><Vibrate size={18} className="text-muted" /> Vibrate on buzz</span>
          <span className={`text-sm font-medium ${haptics ? "text-accent" : "text-muted"}`}>{haptics ? "On" : "Off"}</span>
        </button>
        <Button variant="danger" onClick={onSignOut}><SignOut size={18} /> Sign out</Button>
      </Sheet>

      {toast.node}
    </div>
  );
}

function SoundPicker({ current, onError }: { current: string; onError: (m: string) => void }) {
  const [selected, setSelected] = useState(current);

  const pick = async (id: string) => {
    unlockAudio();
    playBuzzer(id);
    const previous = selected;
    setSelected(id);
    try {
      await api("/api/team", { action: "sound", sound: id });
    } catch (err) {
      setSelected(previous);
      onError(err instanceof ApiError ? err.message : "Couldn't save the sound.");
    }
  };

  return (
    <div className="grid gap-2">
      <p className="flex items-center gap-2 text-sm text-muted"><SpeakerHigh size={16} /> Buzzer sound. The host screen plays it too when you buzz first.</p>
      <div className="grid grid-cols-2 gap-2">
        {BUZZER_SOUNDS.map((s) => (
          <button
            key={s.id}
            onClick={() => pick(s.id)}
            aria-pressed={selected === s.id}
            className={`h-12 rounded-xl px-3 text-left text-sm font-medium transition-[background-color,box-shadow,scale] duration-150 active:scale-[0.96] ${
              selected === s.id ? "bg-accent-soft text-accent shadow-[inset_0_0_0_1px_rgb(63_185_80/0.5)]" : "bg-bg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] hover:bg-surface-2"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SessionOver({ last }: { last: { score: number; rank: number | null; total: number } | null }) {
  return (
    <div className="grid flex-1 place-content-center justify-items-center gap-4 text-center">
      {last ? (
        <>
          <p className="text-sm text-accent">That&apos;s a wrap</p>
          <h1 className="text-4xl font-semibold tracking-tight">
            {last.rank ? `${ordinal(last.rank)} place` : "Thanks for playing"}
          </h1>
          <p className="tnum text-muted">You finished with {last.score} points{last.total ? ` out of ${last.total} teams` : ""}.</p>
        </>
      ) : (
        <>
          <h1 className="text-3xl font-semibold tracking-tight">No session is open yet</h1>
          <p className="max-w-xs text-muted">Keep this page open. The join button appears as soon as the host starts the game.</p>
        </>
      )}
    </div>
  );
}

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      try { lock = await navigator.wakeLock.request("screen"); } catch {}
    };
    const onVisible = () => { if (document.visibilityState === "visible") void acquire(); };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, [active]);
}
