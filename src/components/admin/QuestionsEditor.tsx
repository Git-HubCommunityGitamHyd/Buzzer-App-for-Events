"use client";
// Editor for a round's prepared questions: one card per question, open answer or multiple
// choice, an optional picture (pick a file or paste a screenshot), reorder and delete, plus a
// bulk paste for long lists. Saves the whole list at once.
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ClipboardText, Image as ImageIcon, Plus, Trash, X } from "@phosphor-icons/react";
import { optionLetter } from "@/components/PromptOptions";
import { Button, Field, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/client";
import { MAX_OPTIONS, MIN_OPTIONS, type PreparedQuestion } from "@/lib/types";
import { errorText, IconButton, Textarea } from "./shared";

type Draft = {
  key: string; text: string; kind: "open" | "choice"; answer: string; options: string[]; correct: number | null;
  image: string | null; uploading: boolean;
};

const newKey = () => crypto.randomUUID();

function toDraft(p: PreparedQuestion): Draft {
  const choice = p.options.length > 0;
  return {
    key: newKey(), text: p.text, kind: choice ? "choice" : "open",
    answer: choice ? "" : p.answer,
    options: choice ? p.options : Array(MIN_OPTIONS).fill(""),
    correct: choice ? Math.max(0, p.options.indexOf(p.answer)) : null,
    image: p.image, uploading: false,
  };
}

const blankDraft = (): Draft => ({
  key: newKey(), text: "", kind: "open", answer: "", options: Array(MIN_OPTIONS).fill(""), correct: null, image: null, uploading: false,
});

function toPayload(d: Draft): PreparedQuestion {
  if (d.kind === "open") return { text: d.text.trim(), answer: d.answer.trim(), options: [], image: d.image };
  const options = d.options.map((o) => o.trim());
  return { text: d.text.trim(), answer: d.correct == null ? "" : options[d.correct], options, image: d.image };
}

/** Mirrors the server's rules so problems show on the card instead of as one toast. */
function problemWith(d: Draft): string | null {
  if (!d.text.trim()) return "Write the question.";
  if (d.uploading) return "Wait for the picture to finish uploading.";
  if (d.kind === "open") return null;
  const options = d.options.map((o) => o.trim().toLowerCase());
  if (options.some((o) => !o)) return "Fill in every option or remove the empty ones.";
  if (new Set(options).size !== options.length) return "Two options are the same.";
  if (d.correct == null) return "Mark the correct option.";
  return null;
}

/** "Question | answer" per line; a tab works as the separator too (spreadsheet paste). */
function parsePaste(text: string): Draft[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.search(/\t|(?<!\|)\|(?!\|)/);
      const [q, a] = separator < 0 ? [line, ""] : [line.slice(0, separator), line.slice(separator + 1)];
      return { ...blankDraft(), text: q.trim(), answer: a.trim() };
    });
}

export function QuestionsEditor({
  roundId, initial, revision, onSaved, onDirtyChange,
}: {
  roundId: string;
  initial: PreparedQuestion[];
  revision: string;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => initial.map(toDraft));
  const [savedJson] = useState(() => JSON.stringify(initial.map(toDraft).map(toPayload)));
  const [pasting, setPasting] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const focusKey = useRef<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  const dirty = JSON.stringify(drafts.map(toPayload)) !== savedJson;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  // Focus the question that was just added.
  useEffect(() => {
    if (!focusKey.current) return;
    const el = listRef.current?.querySelector<HTMLTextAreaElement>(`[data-key="${focusKey.current}"] textarea`);
    focusKey.current = null;
    el?.focus();
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [drafts.length]);

  const update = (key: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const move = (i: number, by: -1 | 1) =>
    setDrafts((ds) => {
      const next = [...ds];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const add = () => {
    const d = blankDraft();
    focusKey.current = d.key;
    setDrafts((ds) => [...ds, d]);
  };

  const save = async () => {
    const firstProblem = drafts.find(problemWith);
    if (firstProblem) {
      setShowProblems(true);
      setError("Some questions need fixing first.");
      listRef.current?.querySelector(`[data-key="${firstProblem.key}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`/api/admin/rounds/${roundId}/prompts`, { prompts: drafts.map(toPayload), revision }, "PUT");
      onDirtyChange(false);
      onSaved();
    } catch (err) {
      setError(errorText(err, "Couldn't save the questions."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-pretty text-muted">
          Question 1 of the round shows the first card on the host screen, question 2 the second, and so on. Answers are only shown to the host and scorer.
        </p>
        <Button variant="ghost" size="sm" onClick={() => setPasting((v) => !v)} aria-expanded={pasting}>
          <ClipboardText size={16} /> Paste many
        </Button>
      </div>

      {pasting ? <PastePanel onAdd={(list) => { setDrafts((ds) => [...ds, ...list]); setPasting(false); }} /> : null}

      {drafts.length ? (
        <ol ref={listRef} className="grid gap-3">
          {drafts.map((d, i) => (
            <QuestionCard
              key={d.key} draft={d} index={i} total={drafts.length}
              problem={showProblems ? problemWith(d) : null}
              onChange={(patch) => update(d.key, patch)}
              onMove={(by) => move(i, by)}
              onDelete={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}
            />
          ))}
        </ol>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-2xl px-6 py-10 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
          <p className="font-medium">No questions yet</p>
          <p className="max-w-sm text-sm text-muted">Optional. Skip this if you read questions from slides; the host screen still works.</p>
        </div>
      )}

      <div className="sticky -bottom-5 -mx-5 -mb-5 grid gap-2 bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-1px_0_rgb(255_255_255/0.06)]">
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={add}><Plus size={18} weight="bold" /> Add question</Button>
          <span className="flex-1" />
          <span className="tnum text-sm text-muted">{drafts.length} {drafts.length === 1 ? "question" : "questions"}</span>
          <Button onClick={save} busy={busy} disabled={!dirty}>Save</Button>
        </div>
      </div>
    </div>
  );
}

function QuestionCard({
  draft: d, index, total, problem, onChange, onMove, onDelete,
}: {
  draft: Draft; index: number; total: number; problem: string | null;
  onChange: (patch: Partial<Draft>) => void; onMove: (by: -1 | 1) => void; onDelete: () => void;
}) {
  const setKind = (kind: Draft["kind"]) => {
    if (kind === d.kind) return;
    // Carry the answer across so switching back and forth doesn't lose typing.
    if (kind === "choice") {
      const options = d.answer.trim() ? [d.answer, ...d.options.slice(1)] : d.options;
      onChange({ kind, options, correct: d.answer.trim() ? 0 : d.correct });
    } else {
      onChange({ kind, answer: d.correct == null ? d.answer : d.options[d.correct] ?? "" });
    }
  };
  const picture = usePictureUpload(onChange);
  const setOption = (i: number, value: string) => onChange({ options: d.options.map((o, j) => (j === i ? value : o)) });
  const removeOption = (i: number) => {
    const correct = d.correct == null || d.correct === i ? null : d.correct > i ? d.correct - 1 : d.correct;
    onChange({ options: d.options.filter((_, j) => j !== i), correct });
  };

  return (
    <li data-key={d.key} className={`grid gap-3 rounded-2xl bg-bg/60 p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] ${problem ? "shadow-[inset_0_0_0_1px_rgb(248_81_73/0.5)]" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="tnum rounded-lg bg-white/5 px-2 py-1 font-mono text-xs font-medium text-muted">Q{index + 1}</span>
        <div role="radiogroup" aria-label="Answer type" className="flex gap-1 rounded-xl bg-surface p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
          {(["open", "choice"] as const).map((k) => (
            <button
              key={k} type="button" role="radio" aria-checked={d.kind === k} onClick={() => setKind(k)}
              className={`h-8 rounded-lg px-3 text-sm font-medium transition-[background-color,color] duration-150 ${
                d.kind === k ? "bg-surface-2 text-fg shadow-[0_0_0_1px_rgb(255_255_255/0.08)]" : "text-muted hover:text-fg"
              }`}
            >
              {k === "open" ? "Open answer" : "Multiple choice"}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <IconButton disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move question ${index + 1} up`}><ArrowUp size={18} /></IconButton>
        <IconButton disabled={index === total - 1} onClick={() => onMove(1)} aria-label={`Move question ${index + 1} down`}><ArrowDown size={18} /></IconButton>
        <IconButton tone="danger" onClick={onDelete} aria-label={`Delete question ${index + 1}`}><Trash size={18} /></IconButton>
      </div>

      <Textarea
        value={d.text} onChange={(e) => onChange({ text: e.target.value })} rows={2} maxLength={2000}
        placeholder="What does HTTP stand for?" aria-label={`Question ${index + 1}`} className="min-h-20!"
        onPaste={(e) => {
          const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
          if (!file) return;
          e.preventDefault();
          void picture.upload(file);
        }}
      />
      <PictureField image={d.image} uploading={d.uploading} error={picture.error} onPick={(f) => void picture.upload(f)} onRemove={() => onChange({ image: null })} />

      {d.kind === "open" ? (
        <Field label="Answer" hint="Optional. Shown to the host and scorer.">
          <Input value={d.answer} onChange={(e) => onChange({ answer: e.target.value })} maxLength={500} placeholder="Expected answer" />
        </Field>
      ) : (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Options <span className="font-normal text-muted">· tap the letter of the correct one</span></legend>
          {d.options.map((o, i) => {
            const correct = d.correct === i;
            return (
              <div key={i} className="flex items-center gap-2">
                <button
                  type="button" onClick={() => onChange({ correct: i })} aria-pressed={correct}
                  aria-label={`Mark option ${optionLetter(i)} correct`}
                  className={`grid size-10 shrink-0 place-items-center rounded-xl font-mono text-sm font-semibold transition-[background-color,color,scale] duration-150 active:scale-[0.96] ${
                    correct ? "bg-accent text-[#04110a]" : "bg-surface-2 text-muted hover:text-fg"
                  }`}
                >
                  {correct ? <Check size={16} weight="bold" /> : optionLetter(i)}
                </button>
                <Input value={o} onChange={(e) => setOption(i, e.target.value)} maxLength={200} placeholder={`Option ${optionLetter(i)}`} aria-label={`Option ${optionLetter(i)}`} />
                <IconButton disabled={d.options.length <= MIN_OPTIONS} onClick={() => removeOption(i)} aria-label={`Remove option ${optionLetter(i)}`}><X size={16} /></IconButton>
              </div>
            );
          })}
          {d.options.length < MAX_OPTIONS ? (
            <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => onChange({ options: [...d.options, ""] })}>
              <Plus size={16} /> Add option
            </Button>
          ) : null}
        </fieldset>
      )}

      {problem ? <p className="text-sm text-danger">{problem}</p> : null}
    </li>
  );
}

/** Uploads a picture for one question card and reports progress through the draft. */
function usePictureUpload(onChange: (patch: Partial<Draft>) => void) {
  const [error, setError] = useState("");
  const latestUpload = useRef(0);
  const upload = async (file: File) => {
    const request = ++latestUpload.current;
    setError("");
    onChange({ uploading: true });
    try {
      const res = await fetch("/api/admin/images", { method: "POST", body: file, headers: { "Content-Type": file.type || "application/octet-stream" } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new ApiError(res.status, data.error ?? "Couldn't upload the picture.");
      if (request === latestUpload.current) onChange({ image: data.id, uploading: false });
    } catch (err) {
      if (request !== latestUpload.current) return;
      setError(errorText(err, "Couldn't upload the picture. Check your connection."));
      onChange({ uploading: false });
    }
  };
  return { upload, error };
}

const PICTURE_TYPES = "image/png,image/jpeg,image/webp,image/gif";

function PictureField({
  image, uploading, error, onPick, onRemove,
}: { image: string | null; uploading: boolean; error: string; onPick: (file: File) => void; onRemove: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const pick = () => input.current?.click();
  return (
    <div className="grid gap-2">
      <input
        ref={input} type="file" accept={PICTURE_TYPES} hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      {image ? (
        <div className="flex flex-wrap items-end gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- private, staff-only picture */}
          <img
            src={`/api/images/${image}`} alt="Question picture"
            className="max-h-40 max-w-full rounded-xl bg-white/5 object-contain outline-1 -outline-offset-1 outline-white/10"
          />
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={pick} busy={uploading}>Replace</Button>
            <Button variant="ghost" size="sm" onClick={onRemove} disabled={uploading}><X size={16} /> Remove</Button>
          </div>
        </div>
      ) : (
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={pick} busy={uploading}>
          <ImageIcon size={16} /> {uploading ? "Uploading picture" : "Add picture"}
          <span className="hidden font-normal text-muted sm:inline">· or paste a screenshot into the question</span>
        </Button>
      )}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
    </div>
  );
}

function PastePanel({ onAdd }: { onAdd: (drafts: Draft[]) => void }) {
  const [text, setText] = useState("");
  const parsed = parsePaste(text);
  return (
    <div className="grid gap-3 rounded-2xl bg-bg/60 p-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
      <Field label="One question per line" hint="Put the answer after a |. Pasting two columns from a spreadsheet works too. Turn any of them into multiple choice afterwards.">
        <Textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={5} spellCheck={false} className="font-mono text-sm"
          placeholder={"What does HTTP stand for? | HyperText Transfer Protocol\nWhich company created TypeScript? | Microsoft"}
        />
      </Field>
      <Button variant="secondary" className="justify-self-start" disabled={!parsed.length} onClick={() => onAdd(parsed)}>
        {parsed.length ? `Add ${parsed.length} ${parsed.length === 1 ? "question" : "questions"}` : "Add questions"}
      </Button>
    </div>
  );
}
