"use client";
// Admin home: every event (current and past), creating a new one, and organisation branding.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CaretRight, Plus, SignOut } from "@phosphor-icons/react";
import { Section, Select, StatusPill, errorText, useApiData, type Toast } from "@/components/admin/shared";
import { StaffGate } from "@/components/StaffGate";
import { Sheet } from "@/components/Sheet";
import { Button, EmptyState, Field, Input, Logo, Spinner, useToast } from "@/components/ui";
import { api } from "@/lib/client";
import type { EventSummary, OrgSettings } from "@/lib/events";

export default function AdminPage() {
  return <StaffGate need="admin">{(_me, signOut) => <AdminHome signOut={signOut} />}</StaffGate>;
}

function AdminHome({ signOut }: { signOut: () => void }) {
  const toast = useToast();
  const { data } = useApiData<{ events: EventSummary[] }>("/api/admin/events", toast.show);
  const [creating, setCreating] = useState(false);
  const events = data?.events;

  return (
    <div className="mx-auto min-h-dvh max-w-5xl px-4 pb-16 sm:px-6">
      <header className="flex items-center gap-3 py-4">
        <div className="flex-1"><Logo /></div>
        <Button variant="ghost" size="sm" onClick={signOut}><SignOut size={16} /> Sign out</Button>
      </header>

      <div className="grid gap-12 pt-4">
        <Section
          title="Events"
          description="Each event keeps its own teams, rounds, questions and results. Only one event can be open for sign-in at a time."
          action={<Button onClick={() => setCreating(true)}><Plus size={18} weight="bold" /> New event</Button>}
        >
          {!events ? (
            <div className="grid place-items-center py-16"><Spinner /></div>
          ) : !events.length ? (
            <EmptyState
              title="No events yet"
              body="Create your first event, add the registered teams and set up rounds."
              action={<Button onClick={() => setCreating(true)}>Create an event</Button>}
            />
          ) : (
            <ul className="grid gap-2">
              {events.map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/admin/events/${e.id}`}
                    className="panel grid gap-x-6 gap-y-2 p-4 transition-colors hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{e.name}</p>
                      <p className="truncate text-sm text-muted">
                        {[e.eventDate, e.venue].filter(Boolean).join(" · ") ||
                          `Created ${new Date(e.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}`}
                      </p>
                    </div>
                    <p className="tnum text-sm text-muted">
                      {e.teamCount} teams · {e.roundCount} rounds · {e.questionCount} asked
                      {e.leader ? <> · Leader <strong className="text-fg">{e.leader}</strong></> : null}
                    </p>
                    <div className="flex items-center gap-2 sm:justify-end">
                      <StatusPill status={e.status} />
                      <CaretRight size={16} className="text-subtle" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <OrgSettingsForm toast={toast.show} />
      </div>

      <Sheet open={creating} onClose={() => setCreating(false)} title="New event">
        {creating ? <NewEventForm events={events ?? []} /> : null}
      </Sheet>
      {toast.node}
    </div>
  );
}

function NewEventForm({ events }: { events: EventSummary[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const withRounds = events.filter((e) => e.roundCount > 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/api/admin/events", { name, ...(copyFrom ? { copyRoundsFrom: copyFrom } : {}) });
      router.push(`/admin/events/${id}`);
    } catch (err) {
      setError(errorText(err, "Couldn't create the event."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Event name">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tech Trivia, EPOCH 5" required maxLength={60} autoFocus />
      </Field>
      <Field label="Rounds" hint="Copying brings over round names, points and prepared questions. Teams always start empty.">
        <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
          <option value="">Start with the default rounds</option>
          {withRounds.map((e) => <option key={e.id} value={e.id}>Copy from {e.name}</option>)}
        </Select>
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" size="lg" busy={busy}>Create event</Button>
    </form>
  );
}

function OrgSettingsForm({ toast }: { toast: Toast }) {
  const { data } = useApiData<OrgSettings>("/api/admin/settings", toast);
  const [form, setForm] = useState<OrgSettings | null>(null);
  const [busy, setBusy] = useState(false);
  // Adopt the loaded values once; after that the form owns them.
  if (data && !form) setForm(data);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    try {
      await api("/api/admin/settings", form, "PATCH");
      toast("Saved", "info");
    } catch (err) {
      toast(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Organisation" description="Shown on the public page and in the footer of every screen.">
      {!form ? (
        <div className="grid place-items-center py-10"><Spinner /></div>
      ) : (
        <form onSubmit={save} className="panel grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Name">
            <Input value={form.orgName} onChange={(e) => setForm({ ...form, orgName: e.target.value })} required maxLength={80} />
          </Field>
          <Field label="Website">
            <Input type="url" value={form.orgUrl} onChange={(e) => setForm({ ...form, orgUrl: e.target.value })} placeholder="https://" />
          </Field>
          <Button type="submit" variant="secondary" busy={busy}>Save</Button>
        </form>
      )}
    </Section>
  );
}
