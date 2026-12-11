// Imports prepared questions from a quiz deck (.pptx) into an event's rounds.
//
//   npm run import:deck -- <deck.pptx> [--key answers.md] [--event <eventId>] [--url http://localhost:3000] [--apply]
//
// Reads the deck the way quiz decks are usually built:
//   - a round title slide starts a round: a section header, or a slide with just a number
//     ("02") and a name
//   - a question slide has the question in one text box and the options in another, one
//     option per line; a picture on the slide (a code screenshot, a flag) goes with it
// The answer key is Markdown: "## Round N: Name" headings and numbered lines such as
//   1. What does CPU stand for? → **C (Option 3): Central Processing Unit**
// Without --apply it only prints what it found. With --apply it signs in as admin
// (ADMIN_PASSWORD from .env.local), uploads the pictures and replaces the questions of the
// event's rounds in order: deck round 1 fills the event's first round, and so on.
// Nothing from the deck is written to the repo.
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { unzipSync } from "fflate";

/** Upload formats the app accepts. Others (EMF, SVG) are reported and skipped. */
const PICTURE_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 8;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    key: { type: "string" },
    event: { type: "string" },
    url: { type: "string", default: "http://localhost:3000" },
    apply: { type: "boolean", default: false },
  },
});
const deckPath = positionals[0];
if (!deckPath) {
  console.error("Usage: npm run import:deck -- <deck.pptx> [--key answers.md] [--event <eventId>] [--url <app url>] [--apply]");
  process.exit(1);
}

const files = unzipSync(new Uint8Array(await readFile(deckPath)));
const text = (path) => new TextDecoder().decode(files[path]);
const decode = (s) =>
  s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (_, e) =>
    ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[e.toLowerCase()] ??
    String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));

/** Relationship id -> target path, resolved against the part's folder. */
function rels(part) {
  const dir = part.slice(0, part.lastIndexOf("/"));
  const relsPath = `${dir}/_rels/${part.slice(dir.length + 1)}.rels`;
  if (!files[relsPath]) return {};
  const map = {};
  for (const [, attrs] of text(relsPath).matchAll(/<Relationship\s+([^>]*)>/g)) {
    const id = attrs.match(/(?:^|\s)Id=(["'])(.*?)\1/)?.[2];
    const target = attrs.match(/(?:^|\s)Target=(["'])(.*?)\1/)?.[2];
    if (!id || !target || /(?:^|\s)TargetMode=(["'])External\1/.test(attrs)) continue;
    const path = decode(target);
    const parts = (path.startsWith("/") ? path.slice(1) : `${dir}/${path}`).split("/");
    const out = [];
    for (const p of parts) {
      if (p === "..") out.pop();
      else if (p !== ".") out.push(p);
    }
    map[id] = out.join("/");
  }
  return map;
}

/** Slides in presentation order, each with its layout name, text boxes and largest picture. */
function readSlides() {
  const presRels = rels("ppt/presentation.xml");
  const ids = [...text("ppt/presentation.xml").matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map((m) => m[1]);
  return ids.map((id, i) => {
    const path = presRels[id];
    if (!path || !files[path]) throw new Error(`No slide part found for slide ${i + 1} (${id}).`);
    const xml = text(path);
    const slideRels = rels(path);
    const layoutPath = Object.values(slideRels).find((t) => t.includes("slideLayouts/"));
    const layout = layoutPath ? (text(layoutPath).match(/<p:cSld name="([^"]*)"/)?.[1] ?? "") : "";
    const boxes = [...xml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)]
      .map(([, sp]) => [...sp.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)]
        .flatMap(([, para]) => para.split(/<a:br\b[^>]*\/>|<a:br\b[^>]*>[\s\S]*?<\/a:br>/g)
          .map((line) => decode([...line.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join("")).trim()))
        .filter(Boolean))
      .filter((lines) => lines.length);
    const pictures = [...xml.matchAll(/<p:pic>([\s\S]*?)<\/p:pic>/g)].map(([, pic]) => {
      const ext = pic.match(/<a:ext cx="(\d+)" cy="(\d+)"/);
      return { target: slideRels[pic.match(/r:embed="([^"]+)"/)?.[1]], area: ext ? Number(ext[1]) * Number(ext[2]) : 0 };
    }).filter((p) => p.target);
    const picture = pictures.sort((a, b) => b.area - a.area)[0]?.target ?? null;
    return { number: i + 1, layout, boxes, picture };
  });
}

const isOptions = (box) => box.length >= MIN_OPTIONS && box.length <= MAX_OPTIONS && box.every((l) => l.length <= 200);
/** A round title slide: a section header, or a big number and a name with nothing else. */
const isRoundTitle = (s) =>
  /SECTION_HEADER/i.test(s.layout) ||
  (s.boxes.length <= 3 && !s.boxes.some(isOptions) && s.boxes.some((b) => b.length === 1 && /^\d{1,2}$/.test(b[0])));

/** Rounds of questions. A question slide has a box of 2-8 short lines (options) and a question box. */
function readRounds(slides) {
  const rounds = [];
  for (const s of slides) {
    if (isRoundTitle(s)) {
      const name = s.boxes.flat().filter((t) => !/^\d+$/.test(t)).sort((a, b) => b.length - a.length)[0] ?? `Round ${rounds.length + 1}`;
      rounds.push({ name, questions: [] });
      continue;
    }
    const round = rounds.at(-1);
    if (!round) continue;
    const optionsBox = s.boxes.length > 1 ? s.boxes.find(isOptions) : undefined;
    const questionBox = s.boxes.filter((b) => b !== optionsBox).sort((a, b) => b.join(" ").length - a.join(" ").length)[0];
    if (!questionBox) continue;
    round.questions.push({ slide: s.number, text: questionBox.join(" "), options: optionsBox ?? [], picture: s.picture });
  }
  return rounds;
}

/** Correct option numbers from the answer key: rounds[r][q] = 1-based option, or the answer text. */
function readKey(md, problems) {
  const rounds = new Map();
  let current = null;
  for (const line of md.split("\n")) {
    if (/^#{2,}\s*Round\b/i.test(line)) {
      const number = Number(line.match(/^#{2,}\s*Round\s+(\d+)\b/i)?.[1]);
      if (!Number.isSafeInteger(number) || number < 1 || rounds.has(number)) {
        problems.push(`Invalid or duplicate answer-key heading: ${line.trim()}`);
        current = null;
      } else {
        current = new Map();
        rounds.set(number, current);
      }
      continue;
    }
    const m = line.match(/^\s*(\d+)\.\s*(.*?)\s*(?:→|->)\s*\*\*(.*?)\*\*/);
    if (!m || !current) continue;
    const number = Number(m[1]);
    if (!Number.isSafeInteger(number) || number < 1 || current.has(number)) {
      problems.push(`Invalid or duplicate question number in the answer key: ${line.trim()}`);
      continue;
    }
    const option = m[3].match(/\bOption\s+(\d+)\b/i);
    const answer = option ? m[3].match(/\bOption\s+\d+\s*\)?\s*:\s*(.*)$/i)?.[1] ?? "" : m[3];
    current.set(number, { question: m[2], option: option ? Number(option[1]) : null, answer });
  }
  return rounds;
}

const normal = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Keys often shorten questions ("Python output"), so every key word appearing in the slide is enough. */
const sameQuestion = (fromKey, fromDeck) => {
  const words = new Set(normal(fromDeck).split(" "));
  return normal(fromKey).split(" ").every((w) => words.has(w));
};

const rounds = readRounds(readSlides());
const problems = [];
const key = values.key ? readKey(await readFile(values.key, "utf8"), problems) : new Map();
const warnings = [];
const optionText = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

if (!rounds.length) problems.push("No rounds were found in the deck.");
for (const [number, answers] of key) {
  const round = rounds[number - 1];
  if (!round) problems.push(`The answer key refers to round ${number}, which isn't in the deck.`);
  else if ([...answers.keys()].some((q) => q > round.questions.length)) {
    problems.push(`The answer key refers to a question outside round ${number}.`);
  }
}
for (const [r, round] of rounds.entries()) {
  if (!round.questions.length) problems.push(`Round ${r + 1} has no questions.`);
  console.log(`\nRound ${r + 1}: ${round.name} (${round.questions.length} questions)`);
  for (const [i, q] of round.questions.entries()) {
    const k = key.get(r + 1)?.get(i + 1);
    if (k && !sameQuestion(k.question, q.text)) problems.push(`R${r + 1} Q${i + 1} (slide ${q.slide}): key says "${k.question}", deck says "${q.text}"`);
    if (q.options.length) {
      const index = k?.option == null ? q.options.findIndex((o) => k && optionText(o) === optionText(k.answer)) : k.option - 1;
      q.answer = q.options[index] ?? "";
      if (!q.answer) problems.push(`R${r + 1} Q${i + 1} (slide ${q.slide}): no correct option in the answer key`);
      else if (k?.answer && optionText(k.answer) !== optionText(q.answer)) {
        problems.push(`R${r + 1} Q${i + 1} (slide ${q.slide}): key says "${k.answer}", but option ${index + 1} is "${q.answer}"`);
        q.answer = "";
      }
    } else {
      q.answer = k?.answer ?? "";
    }
    const ext = q.picture?.split(".").pop().toLowerCase();
    if (q.picture && !PICTURE_TYPES[ext]) {
      warnings.push(`R${r + 1} Q${i + 1} (slide ${q.slide}): picture is .${ext}, which the app can't show; skipped`);
      q.picture = null;
    }
    console.log(`  ${String(i + 1).padStart(2)}. ${q.text}${q.picture ? "  [picture]" : ""}`);
    q.options.forEach((o) => console.log(`      ${o === q.answer ? "✓" : "·"} ${o}`));
    if (!q.options.length && q.answer) console.log(`      ✓ ${q.answer}`);
  }
}
if (problems.length || warnings.length) console.log(`\nCheck these:\n- ${[...problems, ...warnings].join("\n- ")}`);

if (!values.apply) {
  console.log("\nPreview only. Add --event <eventId> --apply to save these questions.");
  process.exit(0);
}
if (!values.event) throw new Error("--apply needs --event <eventId> (the id in the admin URL /admin/events/<id>).");
if (problems.length) throw new Error("Fix the deck or answer key before applying the import.");
if (!process.env.ADMIN_PASSWORD) throw new Error("ADMIN_PASSWORD is not set. Add it to .env.local.");

let cookie = "";
async function call(path, body, { method, type } = {}) {
  const res = await fetch(new URL(path, values.url), {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { ...(body === undefined ? {} : { "Content-Type": type ?? "application/json" }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : type ? body : JSON.stringify(body),
  });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path}: ${data.error ?? res.status}`);
  return data;
}

await call("/api/auth/staff", { password: process.env.ADMIN_PASSWORD });
const { rounds: eventRounds } = await call(`/api/admin/events/${values.event}/rounds`);
if (eventRounds.length < rounds.length) throw new Error(`The event has ${eventRounds.length} rounds but the deck has ${rounds.length}. Add rounds first.`);
const prepared = [];
for (const round of rounds) {
  const prompts = [];
  for (const q of round.questions) {
    let image = null;
    if (q.picture) {
      const ext = q.picture.split(".").pop().toLowerCase();
      image = (await call("/api/admin/images", files[q.picture], { type: PICTURE_TYPES[ext] })).id;
    }
    prompts.push({ text: q.text, answer: q.answer, options: q.options, image });
  }
  prepared.push(prompts);
}
await call(`/api/admin/events/${values.event}/rounds`, {
  rounds: prepared.map((prompts, i) => ({ id: eventRounds[i].id, prompts, revision: eventRounds[i].promptRevision })),
}, { method: "PUT" });
for (const [r, prompts] of prepared.entries()) {
  const round = rounds[r];
  const target = eventRounds[r];
  const note = normal(target.name) === normal(round.name) ? "" : ` (deck calls it "${round.name}")`;
  console.log(`Saved ${prompts.length} questions to "${target.name}"${note}.`);
}
