"use client";
// Event details shown on the public page, team-facing options, the projector theme, and
// deleting the event.
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Check } from "@phosphor-icons/react";
import { FitStage } from "@/components/stage/Stage";
import { PREVIEW_SLIDES, sampleStage, type PreviewSlide } from "@/components/stage/samples";
import { Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client";
import { STAGE_THEMES, themeById } from "@/lib/themes";
import type { EventTabProps } from "./context";
import { errorText, Section } from "./shared";

export function SettingsTab({ event, live, reload, toast, confirm }: EventTabProps) {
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

      <ThemePicker eventId={event.id} title={event.name} org={live?.orgName ?? ""} current={event.theme} reload={reload} toast={toast} />

      <Section title="Delete event" description={running ? "End the event before deleting it." : "Removes the event with its teams, rounds and results."}>
        <Button variant="danger" onClick={remove} disabled={running} className="justify-self-start">Delete event</Button>
      </Section>
    </div>
  );
}

const GROUPS = [...new Set(STAGE_THEMES.map((t) => t.group))];

/** Picks the projector theme. Saves on click; the live stage switches right away. */
function ThemePicker({
  eventId, title, org, current, reload, toast,
}: { eventId: string; title: string; org: string; current: string; reload: () => void; toast: EventTabProps["toast"] }) {
  const [theme, setTheme] = useState(themeById(current).id);
  const [slide, setSlide] = useState<PreviewSlide>("question");
  const [saving, setSaving] = useState<string | null>(null);

  const pick = async (id: string) => {
    if (id === theme || saving) return;
    const previous = theme;
    setTheme(id);
    setSaving(id);
    try {
      await api(`/api/admin/events/${eventId}`, { theme: id }, "PATCH");
      reload();
    } catch (err) {
      setTheme(previous);
      toast(errorText(err, "Couldn't change the theme."));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Section
      title="Stage theme"
      description={<>How the projector screen (<a href="/stage" target="tt-stage" className="text-fg underline underline-offset-2">/stage</a>) looks, from the welcome QR to the podium. Changes show on the stage straight away.</>}
    >
      <div className="panel grid gap-3 p-3">
        <FitStage model={sampleStage(slide, { theme, title, org })} still className="aspect-video w-full rounded-xl" />
        <div role="radiogroup" aria-label="Preview slide" className="flex flex-wrap gap-1">
          {PREVIEW_SLIDES.map((s) => (
            <button
              key={s.id} role="radio" aria-checked={slide === s.id} onClick={() => setSlide(s.id)}
              className={`h-9 rounded-xl px-3 text-sm font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96] ${
                slide === s.id ? "bg-surface-2 text-fg shadow-[0_0_0_1px_rgb(255_255_255/0.08)]" : "text-muted hover:text-fg"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      {GROUPS.map((group) => (
        <div key={group} className="grid gap-2">
          <h3 className="text-sm font-medium text-muted">{group}</h3>
          <div role="radiogroup" aria-label={`${group} themes`} className="grid gap-2 sm:grid-cols-2">
            {STAGE_THEMES.filter((t) => t.group === group).map((t) => {
              const on = t.id === theme;
              return (
                <button
                  key={t.id} role="radio" aria-checked={on} onClick={() => pick(t.id)} disabled={!!saving && saving !== t.id}
                  className={`flex items-center gap-3 rounded-2xl p-2.5 text-left transition-[background-color,box-shadow,scale] duration-150 active:scale-[0.98] ${
                    on ? "bg-surface-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.16)]" : "hover:bg-white/5"
                  }`}
                >
                  <span className="relative grid size-12 shrink-0 place-items-center rounded-xl shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]" style={{ background: t.swatches[0] }}>
                    <span className="flex gap-0.5">
                      {t.swatches.slice(1, 4).map((c) => <i key={c} className="size-2.5 rounded-full" style={{ background: c }} />)}
                    </span>
                    {on ? <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-accent text-[#04110a]"><Check size={12} weight="bold" /></span> : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium">{t.name}</span>
                    <span className="block text-sm text-pretty text-muted">{t.note}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </Section>
  );
}
