"use client";
// Rounds of one event: name, points for each outcome, order, and an optional list of
// prepared questions (shown to the host and scorer, never to teams).
import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, ListNumbers, Plus, Trash } from "@phosphor-icons/react";
import { Sheet } from "@/components/Sheet";
import { Button, EmptyState, Field, Input, Spinner } from "@/components/ui";
import { api } from "@/lib/client";
import type { EventRound } from "@/lib/events";
import type { EventTabProps } from "./context";
import { errorText, IconButton, Section, Textarea, useApiData } from "./shared";

const POINT_FIELDS = [
  { key: "correctPoints", label: "Correct" },
  { key: "wrongPoints", label: "Wrong" },
  { key: "stealPoints", label: "Steal correct" },
  { key: "stealWrongPoints", label: "Steal wrong" },
] as const;
type PointKey = (typeof POINT_FIELDS)[number]["key"];

/** "Question | answer" per line; a tab works as the separator too (spreadsheet paste). */
function parsePrompts(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.search(/\t|(?<!\|)\|(?!\|)/);
      return separator < 0
        ? { text: line, answer: "" }
        : { text: line.slice(0, separator).trim(), answer: line.slice(separator + 1).trim() };
    });
}
const formatPrompts = (prompts: EventRound["prompts"]) =>
  prompts.map((p) => (p.answer ? `${p.text} | ${p.answer}` : p.text)).join("\n");

export function RoundsTab({ event, live, version, toast, confirm }: EventTabProps) {
  const { data, reload } = useApiData<{ rounds: EventRound[] }>(`/api/admin/events/${event.id}/rounds`, toast, version);
  const [questionsFor, setQuestionsFor] = useState<EventRound | null>(null);
  const rounds = data?.rounds;

  const call = async (path: string, body: object | undefined, method: string, fallback: string) => {
    try {
      await api(path, body, method);
      reload();
      return true;
    } catch (err) {
      toast(errorText(err, fallback));
      return false;
    }
  };

  const add = () =>
    call(`/api/admin/events/${event.id}/rounds`, {
      name: `Round ${(rounds?.length ?? 0) + 1}`,
      ...Object.fromEntries(POINT_FIELDS.map((f) => [f.key, rounds?.at(-1)?.[f.key] ?? 0])),
    }, "POST", "Couldn't add the round.");

  const remove = async (r: EventRound) => {
    const ok = await confirm({
      title: `Delete ${r.name}?`,
      body: "Its prepared questions go with it. Points already scored stay on the board, labelled as a deleted round.",
      actions: [{ id: "delete", label: "Delete round", variant: "danger" }],
    });
    if (ok) await call(`/api/admin/rounds/${r.id}`, undefined, "DELETE", "Couldn't delete.");
  };

  return (
    <Section
      title="Rounds and points"
      description="The first team to buzz gets the correct or wrong points. If they miss, the next team in the queue answers as a steal. Point changes apply to the next answer scored."
      action={<Button onClick={add}><Plus size={18} weight="bold" /> Add round</Button>}
    >
      {!rounds ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : !rounds.length ? (
        <EmptyState title="No rounds" body="Add at least one round before going live." action={<Button onClick={add}>Add a round</Button>} />
      ) : (
        <ul className="grid gap-3">
          {rounds.map((r, i) => (
            <RoundEditor
              key={`${r.id}:${r.name}:${POINT_FIELDS.map((f) => r[f.key]).join(":")}`}
              round={r} first={i === 0} last={i === rounds.length - 1}
              canDelete={event.status !== "live" || (live?.event?.round != null && live.event.round.id !== r.id)}
              onSave={(body) => call(`/api/admin/rounds/${r.id}`, body, "PATCH", "Couldn't save.")}
              onMove={(move) => call(`/api/admin/rounds/${r.id}`, { move }, "PATCH", "Couldn't move the round.")}
              onDelete={() => remove(r)}
              onQuestions={() => setQuestionsFor(r)}
            />
          ))}
        </ul>
      )}

      <Sheet open={!!questionsFor} onClose={() => setQuestionsFor(null)} title={questionsFor ? `${questionsFor.name} questions` : "Questions"}>
        {questionsFor ? (
          <PromptsForm
            key={questionsFor.id}
            round={questionsFor}
            onSaved={() => { setQuestionsFor(null); reload(); toast("Questions saved", "info"); }}
          />
        ) : null}
      </Sheet>
    </Section>
  );
}

function RoundEditor({
  round, first, last, canDelete, onSave, onMove, onDelete, onQuestions,
}: {
  round: EventRound; first: boolean; last: boolean; canDelete: boolean;
  onSave: (body: object) => Promise<boolean>; onMove: (d: 1 | -1) => void; onDelete: () => void; onQuestions: () => void;
}) {
  const [name, setName] = useState(round.name);
  const [points, setPoints] = useState<Record<PointKey, string>>(
    () => Object.fromEntries(POINT_FIELDS.map((f) => [f.key, String(round[f.key])])) as Record<PointKey, string>,
  );
  const [busy, setBusy] = useState(false);
  const valid = name.trim() !== "" && POINT_FIELDS.every((f) => /^-?\d+$/.test(points[f.key].trim()));
  const dirty = name !== round.name || POINT_FIELDS.some((f) => Number(points[f.key]) !== round[f.key]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    await onSave({ name, ...Object.fromEntries(POINT_FIELDS.map((f) => [f.key, Number(points[f.key])])) });
    setBusy(false);
  };

  return (
    <li className="panel grid gap-4 p-4">
      <form onSubmit={save} className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_auto] lg:items-end">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:contents">
          {POINT_FIELDS.map((f) => (
            <Field key={f.key} label={f.label}>
              <Input inputMode="numeric" className="tnum font-mono" value={points[f.key]} onChange={(e) => setPoints({ ...points, [f.key]: e.target.value })} />
            </Field>
          ))}
        </div>
        <Button type="submit" disabled={!dirty || !valid} busy={busy}>Save</Button>
      </form>
      <div className="flex flex-wrap items-center gap-1 border-t border-white/5 pt-3">
        <Button variant="ghost" size="sm" onClick={onQuestions}>
          <ListNumbers size={16} /> {round.prompts.length ? `${round.prompts.length} questions` : "Add questions"}
        </Button>
        <span className="flex-1" />
        <IconButton disabled={first} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp size={18} /></IconButton>
        <IconButton disabled={last} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown size={18} /></IconButton>
        <IconButton tone="danger" disabled={!canDelete} onClick={onDelete} aria-label={`Delete ${round.name}`}><Trash size={18} /></IconButton>
      </div>
    </li>
  );
}

function PromptsForm({ round, onSaved }: { round: EventRound; onSaved: () => void }) {
  const [text, setText] = useState(() => formatPrompts(round.prompts));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = parsePrompts(text);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/admin/rounds/${round.id}/prompts`, { prompts: parsed }, "PUT");
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't save the questions."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-sm text-muted">
        Optional. Question 1 of the round shows the first line on the host screen, question 2 the second, and so on. The answer after the | is
        shown to the host and scorer only. Leave this empty if you read questions from slides.
      </p>
      <Field label={`One question per line${parsed.length ? ` (${parsed.length})` : ""}`}>
        <Textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={12} spellCheck={false} className="font-mono text-sm"
          placeholder={"What does HTTP stand for? | HyperText Transfer Protocol\nWhich company created TypeScript? | Microsoft"}
        />
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" size="lg" busy={busy}>Save questions</Button>
    </form>
  );
}
