"use client";
// Event details shown on the public page, team-facing options, and deleting the event.
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client";
import type { EventTabProps } from "./context";
import { errorText, Section } from "./shared";

export function SettingsTab({ event, reload, toast, confirm }: EventTabProps) {
  const router = useRouter();
  const [form, setForm] = useState({
    name: event.name, tagline: event.tagline, eventDate: event.eventDate, venue: event.venue, showLeaderboard: event.showLeaderboard,
  });
  const [busy, setBusy] = useState(false);
  const running = event.status === "open" || event.status === "live";

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/admin/events/${event.id}`, form, "PATCH");
      reload();
      toast("Saved", "info");
    } catch (err) {
      toast(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${event.name}?`,
      body: "Its teams, rounds, questions and results are removed for good. Export the results first if you want to keep a record.",
      actions: [{ id: "delete", label: "Delete event", variant: "danger" }],
    });
    if (!ok) return;
    try {
      await api(`/api/admin/events/${event.id}`, undefined, "DELETE");
      router.push("/admin");
    } catch (err) {
      toast(errorText(err, "Couldn't delete."));
    }
  };

  return (
    <div className="grid max-w-2xl gap-12">
      <Section title="Details" description="Shown on the public page that teams see before signing in.">
        <form onSubmit={save} className="panel grid gap-5 p-5">
          <Field label="Event name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={60} />
          </Field>
          <Field label="Tagline">
            <Input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} maxLength={140} placeholder="Fastest finger wins." />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date and time">
              <Input value={form.eventDate} onChange={(e) => setForm({ ...form, eventDate: e.target.value })} placeholder="12 Dec, 2:00 PM" maxLength={60} />
            </Field>
            <Field label="Venue">
              <Input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} placeholder="Seminar Hall" maxLength={80} />
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox" className="size-4 accent-[var(--color-accent)]"
              checked={form.showLeaderboard} onChange={(e) => setForm({ ...form, showLeaderboard: e.target.checked })}
            />
            Show the full leaderboard to teams during the game
          </label>
          <Button type="submit" busy={busy} className="justify-self-start">Save</Button>
        </form>
      </Section>

      <Section title="Delete event" description={running ? "End the event before deleting it." : "Removes the event with its teams, rounds and results."}>
        <Button variant="danger" onClick={remove} disabled={running} className="justify-self-start">Delete event</Button>
      </Section>
    </div>
  );
}
