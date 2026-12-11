"use client";
// One event's control room: lifecycle and live scores, teams, rounds and questions, results
// and settings. The active tab lives in the URL hash so links and reloads keep it.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CaretLeft } from "@phosphor-icons/react";
import { OverviewTab } from "@/components/admin/OverviewTab";
import { ResultsTab } from "@/components/admin/ResultsTab";
import { RoundsTab } from "@/components/admin/RoundsTab";
import { SettingsTab } from "@/components/admin/SettingsTab";
import { StatusPill, useApiData } from "@/components/admin/shared";
import { TeamsTab } from "@/components/admin/TeamsTab";
import { StaffGate } from "@/components/StaffGate";
import { ConnectionBadge, EmptyState, Spinner, useConfirm, useToast } from "@/components/ui";
import { useGame } from "@/hooks/useGame";
import type { EventDetails } from "@/lib/events";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "teams", label: "Teams" },
  { id: "rounds", label: "Rounds" },
  { id: "results", label: "Results" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function EventPage() {
  return <StaffGate need="admin">{() => <EventAdmin />}</StaffGate>;
}

function EventAdmin() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>("overview");
  const { snapshot, connection } = useGame();
  const toast = useToast();
  const confirm = useConfirm();
  // Any game change can affect this page (check-ins, scores), so refetch on every version.
  const version = snapshot?.version;
  const { data: event, error, reload } = useApiData<EventDetails>(`/api/admin/events/${id}`, toast.show, version);

  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1);
      setTab(TABS.some((t) => t.id === h) ? (h as Tab) : "overview");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (connection === "signed-out" || error?.status === 401 || error?.status === 403) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Admin sign-in required" action={<Link href="/staff" className="text-accent">Sign in again</Link>} />
      </main>
    );
  }

  if (error?.status === 404) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Event not found" body="It may have been deleted." action={<Link href="/admin" className="text-accent">Back to events</Link>} />
      </main>
    );
  }
  if (!event) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>;

  const live = snapshot?.event?.id === id ? snapshot : null;
  const ctx = { event, live, version, reload, toast: toast.show, confirm: confirm.ask };

  return (
    <div className="mx-auto min-h-dvh max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center gap-3 py-4">
        <Link href="/admin" aria-label="All events" className="grid size-10 place-items-center rounded-full text-muted transition-colors hover:bg-white/5 hover:text-fg">
          <CaretLeft size={18} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted">Event</p>
          <h1 className="truncate text-xl font-semibold tracking-tight">{event.name}</h1>
        </div>
        <StatusPill status={event.status} />
        <ConnectionBadge connection={connection} />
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
      {tab === "overview" && <OverviewTab {...ctx} />}
      {tab === "teams" && <TeamsTab {...ctx} />}
      {tab === "rounds" && <RoundsTab {...ctx} />}
      {tab === "results" && <ResultsTab {...ctx} />}
      {tab === "settings" && <SettingsTab {...ctx} />}
      {confirm.node}
      {toast.node}
    </div>
  );
}
