"use client";
// Final scores for one session: podium, standings with a per-round breakdown, the full
// scoring log, CSV export, and resume/delete.
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CaretLeft, DownloadSimple, Play, Trash } from "@phosphor-icons/react";
import { StaffGate } from "@/components/StaffGate";
import { Button, EmptyState, Spinner, TeamSwatch, useConfirm, useToast } from "@/components/ui";
import { api, ApiError, ordinal, signed } from "@/lib/client";

type Detail = {
  session: { id: string; name: string; status: "lobby" | "live" | "ended"; createdAt: string; startedAt: string | null; endedAt: string | null };
  teams: { id: string; name: string; color: string; score: number; correct: number; wrong: number }[];
  byRound: { teamId: string; roundId: string | null; roundName: string; position: number | null; points: number }[];
  log: { id: string; kind: string; points: number; note: string; createdAt: string; teamName: string; roundName: string; questionNumber: number | null }[];
};

const KIND_LABEL: Record<string, string> = {
  correct: "Correct", wrong: "Wrong", steal_correct: "Steal, correct", steal_wrong: "Steal, wrong", adjust: "Adjustment",
};

export default function SessionResultsPage() {
  return <StaffGate>{(me) => <Results isAdmin={me.role === "admin"} />}</StaffGate>;
}

function Results({ isAdmin }: { isAdmin: boolean }) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);

  const showToast = toast.show;
  useEffect(() => {
    let cancelled = false;
    api<Detail>(`/api/admin/sessions/${id}`)
      .then((d) => !cancelled && setData(d))
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setMissing(true);
        else showToast(err instanceof ApiError ? err.message : "Couldn't load results.");
      });
    return () => { cancelled = true; };
  }, [id, showToast]);

  const rounds = useMemo(() => {
    const map = new Map<string, { key: string; name: string; position: number }>();
    for (const r of data?.byRound ?? []) {
      const key = r.roundId ?? "deleted";
      if (!map.has(key)) map.set(key, { key, name: r.roundName, position: r.position ?? 999 });
    }
    return [...map.values()].sort((a, b) => a.position - b.position);
  }, [data]);

  const pointsFor = (teamId: string, roundKey: string) =>
    data?.byRound.filter((r) => r.teamId === teamId && (r.roundId ?? "deleted") === roundKey).reduce((s, r) => s + r.points, 0) ?? 0;

  const rankOf = (score: number) => (data?.teams.filter((t) => t.score > score).length ?? 0) + 1;

  const exportCsv = () => {
    if (!data) return;
    const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const header = ["Rank", "Team", ...rounds.map((r) => r.name), "Correct", "Wrong", "Total"];
    const rows = data.teams.map((t) => [rankOf(t.score), t.name, ...rounds.map((r) => pointsFor(t.id, r.key)), t.correct, t.wrong, t.score]);
    const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.session.name.replace(/[^\w-]+/g, "_")}_scores.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resume = async () => {
    try {
      await api("/api/game", { action: "resume", sessionId: id });
      router.push("/host");
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "Couldn't resume.");
    }
  };

  const remove = async () => {
    const ok = await confirm.ask({
      title: "Delete this session?",
      body: "Its questions, buzzes and scores are removed for good. Teams and rounds are kept.",
      actions: [{ id: "delete", label: "Delete session", variant: "danger" }],
    });
    if (!ok) return;
    try {
      await api(`/api/admin/sessions/${id}`, undefined, "DELETE");
      router.push("/admin#sessions");
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : "Couldn't delete.");
    }
  };

  if (missing) return <main className="mx-auto max-w-3xl px-4 py-20"><EmptyState title="Session not found" action={<Link href="/admin#sessions" className="text-accent">Back to sessions</Link>} /></main>;
  if (!data) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;

  const podium = data.teams.slice(0, 3);

  return (
    <div className="mx-auto min-h-dvh max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center gap-3 py-4">
        <Link href="/admin#sessions" aria-label="Back" className="grid size-10 place-items-center rounded-full text-muted hover:bg-white/5 hover:text-fg"><CaretLeft size={18} /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{data.session.name}</h1>
          <p className="text-sm text-muted">
            {new Date(data.session.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            {data.session.status !== "ended" ? ", still running" : ""}
          </p>
        </div>
        <Button variant="secondary" onClick={exportCsv} disabled={!data.teams.length}><DownloadSimple size={18} /> Export CSV</Button>
        {data.session.status === "ended" ? <Button variant="secondary" onClick={resume}><Play size={18} /> Resume</Button> : null}
        {isAdmin ? <Button variant="danger" onClick={remove}><Trash size={18} /> Delete</Button> : null}
      </header>

      {!data.teams.length ? (
        <EmptyState title="No teams played in this session" />
      ) : (
        <div className="grid gap-10">
          <section className="grid gap-3 sm:grid-cols-3 sm:items-end">
            {podium.map((t, i) => (
              <div
                key={t.id}
                className={`panel rise grid gap-2 p-5 ${i === 0 ? "sm:order-2 sm:pb-10 sm:pt-8" : i === 1 ? "sm:order-1" : "sm:order-3"}`}
                style={{ "--i": i } as React.CSSProperties}
              >
                <p className="text-sm font-medium text-muted">{ordinal(rankOf(t.score))} place</p>
                <p className="flex items-center gap-2 truncate text-2xl font-semibold tracking-tight"><TeamSwatch color={t.color} size={12} /> {t.name}</p>
                <p className="tnum font-mono text-3xl font-semibold text-accent">{t.score}</p>
              </div>
            ))}
          </section>

          <section className="grid gap-3">
            <h2 className="text-xl font-semibold tracking-tight">Standings</h2>
            <div className="panel overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">#</th>
                    <th className="px-4 py-3 font-medium">Team</th>
                    {rounds.map((r) => <th key={r.key} className="px-4 py-3 text-right font-medium">{r.name}</th>)}
                    <th className="px-4 py-3 text-right font-medium">Right / wrong</th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {data.teams.map((t) => (
                    <tr key={t.id}>
                      <td className="tnum px-4 py-3 font-mono text-subtle">{rankOf(t.score)}</td>
                      <td className="px-4 py-3"><span className="flex items-center gap-2 font-medium"><TeamSwatch color={t.color} /> {t.name}</span></td>
                      {rounds.map((r) => <td key={r.key} className="tnum px-4 py-3 text-right font-mono">{pointsFor(t.id, r.key)}</td>)}
                      <td className="tnum px-4 py-3 text-right font-mono text-muted">{t.correct} / {t.wrong}</td>
                      <td className="tnum px-4 py-3 text-right font-mono text-base font-semibold">{t.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-3">
            <h2 className="text-xl font-semibold tracking-tight">Scoring log</h2>
            {!data.log.length ? (
              <p className="text-sm text-muted">No points were scored.</p>
            ) : (
              <ol className="panel max-h-[480px] divide-y divide-white/5 overflow-y-auto">
                {data.log.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                    <span className="tnum w-20 font-mono text-subtle">{new Date(e.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{e.teamName}</span>
                    <span className="text-muted">
                      {KIND_LABEL[e.kind] ?? e.kind}
                      {e.questionNumber ? `, ${e.roundName} Q${e.questionNumber}` : e.note ? `, ${e.note}` : ""}
                    </span>
                    <span className={`tnum w-12 text-right font-mono font-semibold ${e.points < 0 ? "text-danger" : e.points > 0 ? "text-accent" : "text-muted"}`}>{signed(e.points)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
      {confirm.node}
      {toast.node}
    </div>
  );
}
