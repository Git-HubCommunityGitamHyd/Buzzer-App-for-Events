"use client";
// Final (or running) standings for one event: podium, per-round breakdown, the scoring log
// and CSV export. This is the record of who played and how they did.
import { useMemo } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { Button, EmptyState, Spinner, TeamSwatch } from "@/components/ui";
import { ordinal, signed } from "@/lib/client";
import type { EventDetails, EventResults, ScoreKind } from "@/lib/events";
import type { EventTabProps } from "./context";
import { downloadCsv, fileSafe, Section, useApiData } from "./shared";

const KIND_LABEL: Record<ScoreKind, string> = {
  correct: "Correct", wrong: "Wrong", steal_correct: "Steal, correct", steal_wrong: "Steal, wrong", adjust: "Adjustment",
};
const DELETED_ROUND = "deleted";

export function ResultsTab({ event, version, toast }: EventTabProps) {
  const { data } = useApiData<EventResults & { event: EventDetails }>(`/api/admin/events/${event.id}/results`, toast, version);

  const rounds = useMemo(() => {
    const map = new Map<string, { key: string; name: string; position: number }>();
    for (const r of data?.byRound ?? []) {
      const key = r.roundId ?? DELETED_ROUND;
      if (!map.has(key)) map.set(key, { key, name: r.roundName, position: r.position ?? Number.MAX_SAFE_INTEGER });
    }
    return [...map.values()].sort((a, b) => a.position - b.position);
  }, [data]);

  if (!data) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (!data.teams.length) return <EmptyState title="No teams in this event" body="Results appear here once teams play." />;

  const pointsFor = (teamId: string, roundKey: string) =>
    data.byRound.filter((r) => r.teamId === teamId && (r.roundId ?? DELETED_ROUND) === roundKey).reduce((s, r) => s + r.points, 0);
  const rankOf = (score: number) => data.teams.filter((t) => t.score > score).length + 1;
  const podium = data.teams.slice(0, 3);

  const exportCsv = () =>
    downloadCsv(`${fileSafe(data.event.name)}_results.csv`, [
      ["Rank", "Team", "Members", ...rounds.map((r) => r.name), "Correct", "Wrong", "Total"],
      ...data.teams.map((t) => [rankOf(t.score), t.name, t.members.join("; "), ...rounds.map((r) => pointsFor(t.id, r.key)), t.correct, t.wrong, t.score]),
    ]);

  return (
    <div className="grid gap-10">
      {data.event.status !== "ended" ? (
        <p className="text-sm text-muted">The event is still {data.event.status === "draft" ? "being set up" : "running"}, so these scores aren&apos;t final.</p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3 sm:items-end" aria-label="Podium">
        {podium.map((t, i) => (
          <div
            key={t.id}
            className={`panel rise grid gap-2 p-5 ${i === 0 ? "sm:order-2 sm:pb-10 sm:pt-8" : i === 1 ? "sm:order-1" : "sm:order-3"}`}
            style={{ "--i": i } as React.CSSProperties}
          >
            <p className="text-sm font-medium text-muted">{ordinal(rankOf(t.score))} place</p>
            <p className="flex items-center gap-2 truncate text-2xl font-semibold tracking-tight"><TeamSwatch color={t.color} size={12} /> {t.name}</p>
            {t.members.length ? <p className="truncate text-sm text-muted">{t.members.join(", ")}</p> : null}
            <p className="tnum font-mono text-3xl font-semibold text-accent">{t.score}</p>
          </div>
        ))}
      </section>

      <Section title="Standings" action={<Button variant="secondary" onClick={exportCsv}><DownloadSimple size={18} /> Export CSV</Button>}>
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
      </Section>

      <Section title="Scoring log">
        {!data.log.length ? (
          <p className="text-sm text-muted">No points scored yet.</p>
        ) : (
          <ol className="panel max-h-[480px] divide-y divide-white/5 overflow-y-auto">
            {data.log.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="tnum w-20 font-mono text-subtle">
                  {new Date(e.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{e.teamName}</span>
                <span className="text-muted">
                  {KIND_LABEL[e.kind]}
                  {e.questionNumber ? `, ${e.roundName || "deleted round"} Q${e.questionNumber}` : e.note ? `, ${e.note}` : ""}
                </span>
                <span className={`tnum w-12 text-right font-mono font-semibold ${e.points < 0 ? "text-danger" : e.points > 0 ? "text-accent" : "text-muted"}`}>
                  {signed(e.points)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </div>
  );
}
