"use client";
// Admin dashboard: live session controls, teams and passwords, rounds and points,
// session history, and event settings. The active tab lives in the URL hash.
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDown, ArrowSquareOut, ArrowUp, Copy, DiceFive, PencilSimple, Plus, Trash, Presentation, ListChecks, SignOut,
} from "@phosphor-icons/react";
import { Leaderboard } from "@/components/Leaderboard";
import { StaffGate } from "@/components/StaffGate";
import { Sheet } from "@/components/Sheet";
import { Button, buttonClass, ConnectionBadge, EmptyState, Field, Input, Logo, Spinner, TeamSwatch, useConfirm, useToast } from "@/components/ui";
import { useAction } from "@/hooks/useAction";
import { useGame } from "@/hooks/useGame";
import { api, ApiError, signed } from "@/lib/client";
import { TEAM_COLORS, type GameSnapshot, type Round } from "@/lib/types";

const TABS = [
  { id: "live", label: "Live" },
  { id: "teams", label: "Teams" },
  { id: "rounds", label: "Rounds" },
  { id: "sessions", label: "Sessions" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function AdminPage() {
  return <StaffGate need="admin">{(_me, signOut) => <Admin signOut={signOut} />}</StaffGate>;
}

function Admin({ signOut }: { signOut: () => void }) {
  const [tab, setTab] = useState<Tab>("live");
  const { snapshot, connection } = useGame();
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1);
      if (TABS.some((t) => t.id === h)) setTab(h as Tab);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const ctx: Ctx = { snapshot, toast: toast.show, confirm: confirm.ask };

  return (
    <div className="mx-auto min-h-dvh max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex items-center gap-3 py-4">
        <div className="flex-1"><Logo /></div>
        <ConnectionBadge connection={connection} />
        <Button variant="ghost" size="sm" onClick={signOut}><SignOut size={16} /> Sign out</Button>
      </header>
      <nav className="-mx-4 mb-8 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex w-max gap-1 rounded-2xl bg-surface p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
          {TABS.map((t) => (
            <a
              key={t.id}
              href={`#${t.id}`}
              aria-current={tab === t.id ? "page" : undefined}
              className={`grid h-10 place-items-center rounded-xl px-4 text-sm font-medium transition-[background-color,color] duration-150 ${
                tab === t.id ? "bg-surface-2 text-fg shadow-[0_0_0_1px_rgb(255_255_255/0.08)]" : "text-muted hover:text-fg"
              }`}
            >
              {t.label}
            </a>
          ))}
        </div>
      </nav>
      {tab === "live" && <LiveTab {...ctx} />}
      {tab === "teams" && <TeamsTab {...ctx} />}
      {tab === "rounds" && <RoundsTab {...ctx} />}
      {tab === "sessions" && <SessionsTab {...ctx} />}
      {tab === "settings" && <SettingsTab {...ctx} />}
      {confirm.node}
      {toast.node}
    </div>
  );
}

type Ctx = {
  snapshot: GameSnapshot | null;
  toast: (m: string, tone?: "error" | "info") => void;
  confirm: ReturnType<typeof useConfirm>["ask"];
};

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Loads a list from an admin endpoint and reloads it whenever the live game version changes. */
function useAdminList<T>(path: string, key: string, version: number | undefined, toast: Ctx["toast"]) {
  const [data, setData] = useState<T[] | null>(null);
  const reload = useCallback(async () => {
    try {
      const res = await api<Record<string, T[]>>(path);
      setData(res[key]);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't load data.");
    }
  }, [path, key, toast]);
  useEffect(() => {
    let cancelled = false;
    api<Record<string, T[]>>(path)
      .then((res) => !cancelled && setData(res[key]))
      .catch((err) => toast(err instanceof ApiError ? err.message : "Couldn't load data."));
    return () => { cancelled = true; };
  }, [path, key, toast, version]);
  return { data, reload };
}

// ---------------- Live ----------------

function LiveTab({ snapshot, toast, confirm }: Ctx) {
  const { run, busy } = useAction(toast);
  const [name, setName] = useState("");
  const session = snapshot?.session;

  if (!snapshot) return <div className="grid place-items-center py-20"><Spinner /></div>;

  return (
    <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
      <Section title="Current session">
        {!session ? (
          <form
            className="panel grid gap-4 p-5"
            onSubmit={(e) => { e.preventDefault(); void run("create", { action: "create", name }).then((r) => r && setName("")); }}
          >
            <p className="text-sm text-muted">No session is open. Create one and teams can join right away.</p>
            <Field label="Session name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="EPOCH 5 Finals" required />
            </Field>
            <Button type="submit" busy={busy === "create"} className="justify-self-start">Open session</Button>
          </form>
        ) : (
          <div className="panel grid gap-5 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="flex-1 text-lg font-semibold">{session.name}</h3>
              <span className={`rounded-full px-3 py-1 text-sm font-medium ${session.status === "live" ? "bg-accent-soft text-accent" : "bg-white/5 text-muted"}`}>
                {session.status === "live" ? "Live" : "Lobby"}
              </span>
            </div>
            <dl className="grid grid-cols-3 gap-4">
              <Stat label="Teams joined" value={snapshot.teams.length} />
              <Stat label="Online" value={snapshot.teams.filter((t) => t.online).length} />
              <Stat label="Question" value={snapshot.question ? `${snapshot.question.number}` : "-"} />
            </dl>
            <p className="text-sm text-muted">Round: {session.round?.name ?? "none selected"}</p>
            <div className="flex flex-wrap gap-2">
              {session.status === "lobby" ? (
                <Button onClick={() => run("live", { action: "live" })} busy={busy === "live"}>Go live</Button>
              ) : null}
              <Link href="/host" className={buttonClass("secondary")}><Presentation size={18} /> Host screen</Link>
              <Link href="/scorer" className={buttonClass("secondary")}><ListChecks size={18} /> Scorer</Link>
              <Button
                variant="danger"
                busy={busy === "end"}
                onClick={async () => {
                  const ok = await confirm({ title: "End this session?", body: "Teams see their final place. You can resume it later from Sessions.", actions: [{ id: "end", label: "End session", variant: "danger" }] });
                  if (ok) await run("end", { action: "end" });
                }}
              >
                End session
              </Button>
            </div>
          </div>
        )}
        {session ? <AdjustForm snapshot={snapshot} toast={toast} /> : null}
      </Section>
      <Section title="Scoreboard">
        <div className="panel p-3">
          <Leaderboard teams={snapshot.teams} showOnline />
        </div>
      </Section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum text-2xl font-semibold">{value}</dd>
    </div>
  );
}

function AdjustForm({ snapshot, toast }: { snapshot: GameSnapshot; toast: Ctx["toast"] }) {
  const { run, busy } = useAction(toast);
  const [teamId, setTeamId] = useState("");
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(points);
    if (!teamId || !Number.isInteger(n) || n === 0) return toast("Pick a team and a whole number of points.");
    const ok = await run("adjust", { action: "adjust", sessionId: snapshot.session!.id, teamId, points: n, note });
    if (ok) {
      toast(`${signed(n)} applied`, "info");
      setPoints("");
      setNote("");
    }
  };

  return (
    <form onSubmit={submit} className="panel grid gap-4 p-5">
      <div className="grid gap-1">
        <h3 className="font-semibold">Adjust a score</h3>
        <p className="text-sm text-muted">For bonus points or fixing a mistake. Use a negative number to take points away.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Team">
          <select
            value={teamId} onChange={(e) => setTeamId(e.target.value)} required
            className="h-11 rounded-xl bg-bg px-3 text-[15px] shadow-[0_0_0_1px_rgb(255_255_255/0.1)] outline-none focus:shadow-[0_0_0_2px_var(--color-accent)]"
          >
            <option value="">Choose a team</option>
            {snapshot.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Points">
          <Input inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="-2" required />
        </Field>
      </div>
      <Field label="Reason (optional)">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bonus for best team name" />
      </Field>
      <Button type="submit" variant="secondary" busy={busy === "adjust"} className="justify-self-start">Apply</Button>
    </form>
  );
}

// ---------------- Teams ----------------

type TeamRow = { id: string; name: string; username: string; color: string; sound: string };

function randomPassword() {
  const words = ["byte", "pixel", "stack", "cloud", "kernel", "octo", "commit", "merge", "lambda", "token", "vector", "socket"];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  return `${pick()}-${pick()}-${Math.floor(10 + Math.random() * 90)}`;
}

function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
}

function TeamsTab({ snapshot, toast, confirm }: Ctx) {
  const { data: teams, reload } = useAdminList<TeamRow>("/api/admin/teams", "teams", snapshot?.version, toast);
  const [editing, setEditing] = useState<TeamRow | "new" | null>(null);
  const [created, setCreated] = useState<{ name: string; username: string; password: string } | null>(null);

  const remove = async (t: TeamRow) => {
    const ok = await confirm({
      title: `Delete ${t.name}?`,
      body: "Their buzzes and points are removed from every session, including past results. This can't be undone.",
      actions: [{ id: "delete", label: "Delete team", variant: "danger" }],
    });
    if (!ok) return;
    try {
      await api(`/api/admin/teams/${t.id}`, undefined, "DELETE");
      await reload();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't delete.");
    }
  };

  return (
    <Section
      title="Teams"
      action={<Button onClick={() => setEditing("new")}><Plus size={18} weight="bold" /> Add team</Button>}
    >
      {created ? (
        <div className="grid gap-3 rounded-2xl bg-accent-soft p-4 shadow-[inset_0_0_0_1px_rgb(63_185_80/0.3)] sm:flex sm:items-center">
          <p className="flex-1 text-sm">
            Saved <strong>{created.name}</strong>. Username <code className="font-mono text-accent">{created.username}</code>, password{" "}
            <code className="font-mono text-accent">{created.password}</code>. Passwords are stored hashed, so copy it now.
          </p>
          <div className="flex gap-2">
            <Button
              size="sm" variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(`${created.name}\nUsername: ${created.username}\nPassword: ${created.password}`);
                toast("Copied", "info");
              }}
            >
              <Copy size={16} /> Copy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>Dismiss</Button>
          </div>
        </div>
      ) : null}

      {!teams ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : !teams.length ? (
        <EmptyState title="No teams yet" body="Add each team with a username and password, then hand the details out at the venue." action={<Button onClick={() => setEditing("new")}>Add the first team</Button>} />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {teams.map((t) => (
            <li key={t.id} className="panel flex items-center gap-3 p-4">
              <TeamSwatch color={t.color} size={14} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{t.name}</p>
                <p className="truncate font-mono text-sm text-muted">{t.username}</p>
              </div>
              <button onClick={() => setEditing(t)} aria-label={`Edit ${t.name}`} className="grid size-10 place-items-center rounded-full text-muted hover:bg-white/5 hover:text-fg"><PencilSimple size={18} /></button>
              <button onClick={() => remove(t)} aria-label={`Delete ${t.name}`} className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"><Trash size={18} /></button>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "Add team" : "Edit team"}>
        {editing ? (
          <TeamForm
            key={editing === "new" ? "new" : editing.id}
            team={editing === "new" ? null : editing}
            usedColors={(teams ?? []).map((t) => t.color)}
            onSaved={async (info) => {
              setEditing(null);
              if (info.password) setCreated(info as { name: string; username: string; password: string });
              await reload();
            }}
          />
        ) : null}
      </Sheet>
    </Section>
  );
}

function TeamForm({
  team, usedColors, onSaved,
}: {
  team: TeamRow | null;
  usedColors: string[];
  onSaved: (info: { name: string; username: string; password?: string }) => void;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [username, setUsername] = useState(team?.username ?? "");
  const [usernameTouched, setUsernameTouched] = useState(!!team);
  const [password, setPassword] = useState(team ? "" : randomPassword());
  const [color, setColor] = useState(team?.color ?? TEAM_COLORS.find((c) => !usedColors.includes(c)) ?? TEAM_COLORS[0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = { name, username, color, ...(password ? { password } : {}) };
      if (team) await api(`/api/admin/teams/${team.id}`, body, "PATCH");
      else await api("/api/admin/teams", body);
      onSaved({ name, username: username.toLowerCase(), password: password || undefined });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Team name">
        <Input
          value={name} required maxLength={40} autoFocus
          onChange={(e) => {
            setName(e.target.value);
            if (!usernameTouched) setUsername(slug(e.target.value));
          }}
        />
      </Field>
      <Field label="Username" hint="Lowercase letters, numbers, dot, dash or underscore.">
        <Input
          value={username} required autoCapitalize="none" spellCheck={false} className="font-mono"
          onChange={(e) => { setUsername(e.target.value); setUsernameTouched(true); }}
        />
      </Field>
      <Field label={team ? "New password" : "Password"} hint={team ? "Leave empty to keep the current one. Changing it signs the team out on every device." : undefined}>
        <div className="flex gap-2">
          <Input value={password} onChange={(e) => setPassword(e.target.value)} required={!team} className="font-mono" />
          <Button type="button" variant="secondary" onClick={() => setPassword(randomPassword())} aria-label="Generate password"><DiceFive size={18} /></Button>
        </div>
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div className="flex flex-wrap gap-2">
          {TEAM_COLORS.map((c) => (
            <button
              key={c} type="button" onClick={() => setColor(c)} aria-label={c} aria-pressed={color === c}
              className={`size-9 rounded-xl transition-[scale,box-shadow] duration-150 active:scale-[0.96] ${color === c ? "shadow-[0_0_0_2px_var(--color-bg),0_0_0_4px_var(--color-fg)]" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" size="lg" busy={busy}>{team ? "Save changes" : "Add team"}</Button>
    </form>
  );
}

// ---------------- Rounds ----------------

function RoundsTab({ snapshot, toast, confirm }: Ctx) {
  const { data: rounds, reload } = useAdminList<Round>("/api/admin/rounds", "rounds", snapshot?.version, toast);

  const add = async () => {
    try {
      await api("/api/admin/rounds", { name: `Round ${(rounds?.length ?? 0) + 1}`, correctPoints: 5, wrongPoints: -3, stealPoints: 3, stealWrongPoints: 0 });
      await reload();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't add the round.");
    }
  };

  const patch = async (id: string, body: object) => {
    try {
      await api(`/api/admin/rounds/${id}`, body, "PATCH");
      await reload();
      return true;
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't save.");
      return false;
    }
  };

  const remove = async (r: Round) => {
    const ok = await confirm({
      title: `Delete ${r.name}?`,
      body: "Points already scored in this round stay on the scoreboard, labelled as a deleted round.",
      actions: [{ id: "delete", label: "Delete round", variant: "danger" }],
    });
    if (!ok) return;
    try {
      await api(`/api/admin/rounds/${r.id}`, undefined, "DELETE");
      await reload();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't delete.");
    }
  };

  return (
    <Section title="Rounds and points" action={<Button onClick={add}><Plus size={18} weight="bold" /> Add round</Button>}>
      <p className="max-w-[70ch] text-sm text-muted">
        The first team to answer gets the correct or wrong points. If they miss, the next team in the buzz queue answers as a steal. Changes apply to the next answer scored; points already given don&apos;t change.
      </p>
      {!rounds ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : !rounds.length ? (
        <EmptyState title="No rounds" body="Add at least one round before going live." />
      ) : (
        <ul className="grid gap-3">
          {rounds.map((r, i) => (
            <RoundEditor
              key={`${r.id}:${r.name}:${r.correctPoints}:${r.wrongPoints}:${r.stealPoints}:${r.stealWrongPoints}`}
              round={r} first={i === 0} last={i === rounds.length - 1}
              onSave={(b) => patch(r.id, b)} onMove={(d) => patch(r.id, { move: d })} onDelete={() => remove(r)}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

function RoundEditor({
  round, first, last, onSave, onMove, onDelete,
}: {
  round: Round; first: boolean; last: boolean;
  onSave: (b: object) => Promise<boolean>; onMove: (d: 1 | -1) => void; onDelete: () => void;
}) {
  const [form, setForm] = useState({
    name: round.name,
    correctPoints: String(round.correctPoints),
    wrongPoints: String(round.wrongPoints),
    stealPoints: String(round.stealPoints),
    stealWrongPoints: String(round.stealWrongPoints),
  });
  const [busy, setBusy] = useState(false);
  const dirty =
    form.name !== round.name || Number(form.correctPoints) !== round.correctPoints || Number(form.wrongPoints) !== round.wrongPoints ||
    Number(form.stealPoints) !== round.stealPoints || Number(form.stealWrongPoints) !== round.stealWrongPoints;

  const nums = ["correctPoints", "wrongPoints", "stealPoints", "stealWrongPoints"] as const;
  const valid = form.name.trim() && nums.every((k) => /^-?\d+$/.test(form[k].trim()));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    await onSave({ name: form.name, ...Object.fromEntries(nums.map((k) => [k, Number(form[k])])) });
    setBusy(false);
  };

  const labels: Record<(typeof nums)[number], string> = {
    correctPoints: "Correct", wrongPoints: "Wrong", stealPoints: "Steal correct", stealWrongPoints: "Steal wrong",
  };

  return (
    <li className="panel p-4">
      <form onSubmit={save} className="grid gap-4 lg:grid-cols-[1.3fr_repeat(4,minmax(0,1fr))_auto] lg:items-end">
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={40} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:contents">
          {nums.map((k) => (
            <Field key={k} label={labels[k]}>
              <Input inputMode="numeric" className="tnum font-mono" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button type="submit" size="md" disabled={!dirty || !valid} busy={busy}>Save</Button>
          <button type="button" disabled={first} onClick={() => onMove(-1)} aria-label="Move up" className="grid size-10 place-items-center rounded-full text-muted hover:bg-white/5 hover:text-fg disabled:opacity-30"><ArrowUp size={18} /></button>
          <button type="button" disabled={last} onClick={() => onMove(1)} aria-label="Move down" className="grid size-10 place-items-center rounded-full text-muted hover:bg-white/5 hover:text-fg disabled:opacity-30"><ArrowDown size={18} /></button>
          <button type="button" onClick={onDelete} aria-label="Delete round" className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"><Trash size={18} /></button>
        </div>
      </form>
    </li>
  );
}

// ---------------- Sessions ----------------

type SessionRow = {
  id: string; name: string; status: "lobby" | "live" | "ended"; createdAt: string;
  teamCount: number; questionCount: number; leader: string | null;
};

function SessionsTab({ snapshot, toast }: Ctx) {
  const { data: sessions } = useAdminList<SessionRow>("/api/admin/sessions", "sessions", snapshot?.version, toast);
  if (!sessions) return <div className="grid place-items-center py-16"><Spinner /></div>;
  return (
    <Section title="Sessions">
      {!sessions.length ? (
        <EmptyState title="No sessions yet" body="Open one from the Live tab or the host screen." />
      ) : (
        <ul className="grid gap-2">
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/sessions/${s.id}`} className="panel flex flex-wrap items-center gap-x-6 gap-y-2 p-4 transition-colors hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{s.name}</p>
                  <p className="text-sm text-muted">{new Date(s.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>
                </div>
                <p className="tnum text-sm text-muted">{s.teamCount} teams, {s.questionCount} questions</p>
                <p className="text-sm">{s.leader ? <>Leader: <strong>{s.leader}</strong></> : <span className="text-muted">No points yet</span>}</p>
                <span className={`rounded-full px-3 py-1 text-xs font-medium ${s.status === "ended" ? "bg-white/5 text-muted" : "bg-accent-soft text-accent"}`}>
                  {s.status === "ended" ? "Ended" : s.status === "live" ? "Live" : "Lobby"}
                </span>
                <ArrowSquareOut size={16} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ---------------- Settings ----------------

type Settings = { eventName: string; tagline: string; eventDate: string; venue: string; showLeaderboardToTeams: boolean };

function SettingsTab({ toast }: Ctx) {
  const [form, setForm] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Settings>("/api/admin/settings").then(setForm).catch(() => toast("Couldn't load settings."));
  }, [toast]);

  if (!form) return <div className="grid place-items-center py-16"><Spinner /></div>;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/admin/settings", form, "PATCH");
      toast("Settings saved", "info");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Event settings">
      <form onSubmit={save} className="panel grid max-w-2xl gap-5 p-5">
        <p className="text-sm text-muted">Shown on the public page that teams see before signing in.</p>
        <Field label="Event name">
          <Input value={form.eventName} onChange={(e) => setForm({ ...form, eventName: e.target.value })} required maxLength={60} />
        </Field>
        <Field label="Tagline">
          <Input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} maxLength={140} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date and time">
            <Input value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} placeholder="12 Dec, 2:00 PM" maxLength={60} />
          </Field>
          <Field label="Venue">
            <Input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="Seminar Hall, GITAM Hyderabad" maxLength={80} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={form.showLeaderboardToTeams} onChange={(e) => setForm({ ...form, showLeaderboardToTeams: e.target.checked })} />
          Show the full leaderboard to teams during the game
        </label>
        <Button type="submit" busy={busy} className="justify-self-start">Save settings</Button>
      </form>
    </Section>
  );
}
