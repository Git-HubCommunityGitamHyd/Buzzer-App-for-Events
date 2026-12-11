"use client";
// Event lifecycle (draft → check-in open → live → ended), links to the host and scorer
// screens, the live scoreboard and manual score adjustments.
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ListChecks, Presentation } from "@phosphor-icons/react";
import { Leaderboard } from "@/components/Leaderboard";
import { Button, buttonClass, Field, Input } from "@/components/ui";
import { useAction } from "@/hooks/useAction";
import { signed } from "@/lib/client";
import type { EventTeam } from "@/lib/events";
import type { EventTabProps } from "./context";
import { Section, Select, Stat, useApiData, type Toast } from "./shared";

const STEP_COPY = {
  draft: "Set up teams and rounds. Teams can't sign in until you open check-in.",
  open: "Teams can sign in now and wait in the lobby. Go live when you're ready to start questions.",
  live: "The game is running. Run it from the host and scorer screens.",
  ended: "The event is over and the results are final. Resume it if you ended it by mistake.",
} as const;

export function OverviewTab({ event, live, version, reload, toast, confirm }: EventTabProps) {
  const { run, busy } = useAction(toast);
  const { data } = useApiData<{ teams: EventTeam[] }>(`/api/admin/events/${event.id}/teams`, toast, version);
  const teams = data?.teams ?? [];
  const checkedIn = teams.filter((t) => t.firstSeen).length;

  const status = (to: "open" | "draft" | "resume") => run(to, { to }, `/api/admin/events/${event.id}/status`).then((r) => { if (r !== null) reload(); });
  const game = (action: "live" | "end") => run(action, { action, eventId: event.id }).then((r) => { if (r !== null) reload(); });

  const end = async () => {
    const ok = await confirm({
      title: `End ${event.name}?`,
      body: "Teams see their final place and can't buzz any more. You can resume it later if this was a mistake.",
      actions: [{ id: "end", label: "End event", variant: "danger" }],
    });
    if (ok) await game("end");
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
      <div className="grid content-start gap-10">
        <Section title="Status" description={STEP_COPY[event.status]}>
          <div className="panel grid gap-5 p-5">
            <dl className="grid grid-cols-3 gap-4">
              <Stat label="Teams" value={teams.length} />
              <Stat label="Checked in" value={checkedIn} />
              {live ? <Stat label="Online now" value={live.teams.filter((t) => t.online).length} /> : null}
            </dl>
            {live?.event?.round ? (
              <p className="text-sm text-muted">
                {live.event.round.name}
                {live.question ? `, question ${live.question.number}` : ", no question yet"}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {event.status === "draft" ? (
                <Button onClick={() => status("open")} busy={busy === "open"} disabled={!teams.length}>Open check-in</Button>
              ) : null}
              {event.status === "open" ? (
                <>
                  <Button onClick={() => game("live")} busy={busy === "live"} disabled={!live?.event?.round}>Go live</Button>
                  <Button variant="ghost" onClick={() => status("draft")} busy={busy === "draft"}>Back to draft</Button>
                </>
              ) : null}
              {event.status === "open" || event.status === "live" ? (
                <>
                  <Link href="/host" className={buttonClass("secondary")}><Presentation size={18} /> Host screen</Link>
                  <Link href="/scorer" className={buttonClass("secondary")}><ListChecks size={18} /> Scorer</Link>
                </>
              ) : null}
              {event.status === "live" ? <Button variant="danger" onClick={end} busy={busy === "end"}>End event</Button> : null}
              {event.status === "ended" ? (
                <>
                  <a href="#results" className={buttonClass("secondary")}>See results</a>
                  <Button variant="ghost" onClick={() => status("resume")} busy={busy === "resume"}>Resume event</Button>
                </>
              ) : null}
            </div>
            {event.status === "draft" && !teams.length ? (
              <p className="text-sm text-muted">Add teams in the <a href="#teams" className="text-accent">Teams</a> tab first.</p>
            ) : null}
          </div>
        </Section>
        {teams.length ? <AdjustForm eventId={event.id} roundId={live ? live.event?.round?.id ?? null : event.currentRoundId} teams={teams} toast={toast} /> : null}
      </div>

      <Section title="Scoreboard" description={live ? "Updates live." : "Shown while the event is open or live. Final scores are in Results."}>
        {live ? (
          <div className="panel p-3"><Leaderboard teams={live.teams} showOnline /></div>
        ) : (
          <a href="#results" className={buttonClass("secondary", "md", "justify-self-start")}>Open results</a>
        )}
      </Section>
    </div>
  );
}

function AdjustForm({ eventId, roundId, teams, toast }: { eventId: string; roundId: string | null; teams: EventTeam[]; toast: Toast }) {
  const { run, busy } = useAction(toast);
  const [teamId, setTeamId] = useState("");
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(points);
    if (!teamId || !Number.isInteger(n) || n === 0) return toast("Pick a team and a whole number of points.");
    if ((await run("adjust", { action: "adjust", eventId, roundId, teamId, points: n, note })) !== null) {
      toast(`${signed(n)} applied`, "info");
      setPoints("");
      setNote("");
    }
  };

  return (
    <Section title="Adjust a score" description="For bonus points or fixing a mistake. Use a negative number to take points away. Every change shows in the scoring log.">
      <form onSubmit={submit} className="panel grid gap-4 p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <Field label="Team">
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)} required>
              <option value="">Choose a team</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </Field>
          <Field label="Points">
            <Input inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="-2" required className="tnum font-mono" />
          </Field>
        </div>
        <Field label="Reason (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bonus for best team name" maxLength={120} />
        </Field>
        <Button type="submit" variant="secondary" busy={busy === "adjust"} className="justify-self-start">Apply</Button>
      </form>
    </Section>
  );
}
