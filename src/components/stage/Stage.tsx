"use client";
// The projector slide. Renders a StageModel (see lib/stage.ts) in any theme at 1920x1080;
// <FitStage> scales it to whatever box it sits in. `still` renders the settled frame with no
// motion, for previews. Slides cross-fade when the model's key changes; within a slide only
// the buzz and correct moments animate.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { displayUrl, type Answering, type StageModel, type StageRound, type StageScene, type StageTeam } from "@/lib/stage";
import { themeById } from "@/lib/themes";
import { decorSvg } from "./decor";
import { stageFontVars } from "./fonts";
import "./stage.css";

declare module "react" {
  interface CSSProperties {
    [token: `--${string}`]: string | number | undefined;
  }
}

/** How long the full-screen buzz card stays before it docks below the question. */
const DOCK_AFTER_MS = 2400;
const STAGE_W = 1920;
const STAGE_H = 1080;
/** Up to this many teams fit one leaderboard column; the board shows twice this at most. */
const BOARD_COLUMN = 8;
const BOARD_MAX = 20;
const DENSE = new Set<StageScene["kind"]>(["roundcard", "question", "board", "podium"]);

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const pad = (n: number) => String(n).padStart(2, "0");
const roundColor = (r: StageRound) => `var(--r${(r.index % 3) + 1})`;
const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** Headline size class by length, so long titles and questions still fit. */
const sizeFor = (text: string, mid: number, long: number) => (text.length > long ? "long" : text.length > mid ? "mid" : "");

/** Question text size (before the theme's display scale) when it's short. */
const QUESTION_PX = 74;
const ANSWER_PX = 62;
/** Question and option text: full size up to this many characters, then it shrinks as the text grows. */
const FULL_SIZE_CHARS = { question: 120, option: 60, answer: 100 };
const MIN_TEXT_PX = { question: 28, option: 20, answer: 28 };
/**
 * Safety net for text near the length limits: if the question area still overflows, everything in
 * it shrinks by this step until it fits, down to this fraction of the length-based size.
 */
const FIT_STEP = 0.05;
const MIN_FIT = 0.5;
/** Largest option text for each layout: four options, more than four, and either next to a picture. */
const OPTION_PX = { roomy: 42, many: 34, picture: 40, pictureMany: 30 };

/**
 * Font size that shrinks smoothly with length. Past `fullUntil` characters it keeps the text's area
 * roughly the same (size falls with the square root of the length), and never goes below `min`.
 */
const shrinkWith = (length: number, max: number, fullUntil: number, min: number) =>
  Math.round(Math.max(min, Math.min(max, max * Math.sqrt(fullUntil / Math.max(length, 1)))));

export function Stage({ model, still = false, style }: { model: StageModel; still?: boolean; style?: CSSProperties }) {
  const theme = themeById(model.theme);
  const decor = useMemo(() => decorSvg(theme.decor, { title: model.title, org: model.org }), [theme.decor, model.title, model.org]);
  const scene = <Scene scene={model.scene} still={still} />;
  return (
    <div
      className={`stage ${stageFontVars} ${still ? "still" : ""}`} style={style}
      data-theme={theme.id} data-tone={theme.tone} data-dense={DENSE.has(model.scene.kind) ? "" : undefined}
    >
      <div aria-hidden dangerouslySetInnerHTML={{ __html: decor }} />
      <div className="scenes">
        {still ? (
          <div className="scene">{scene}</div>
        ) : (
          <AnimatePresence initial={false}>
            <motion.div
              key={model.key} className="scene"
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }}
            >
              {scene}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

/** Scales the 1920x1080 stage to fit its box, centered, keeping the aspect ratio. */
export function FitStage({ model, still, className = "" }: { model: StageModel; still?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(el.clientWidth / STAGE_W, el.clientHeight / STAGE_H));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={box} className={`stage-fit ${className}`}>
      <Stage model={model} still={still} style={{ transform: `translate(-50%, -50%) scale(${scale})`, visibility: scale ? "visible" : "hidden" }} />
    </div>
  );
}

function Scene({ scene, still }: { scene: StageScene; still: boolean }) {
  switch (scene.kind) {
    case "idle":
      return (
        <div className="center idle">
          <div className="stagger">
            <div className="kicker">{scene.org}</div>
            <h1 className="title disp caps">Starting soon</h1>
          </div>
        </div>
      );
    case "welcome":
      return <Welcome scene={scene} />;
    case "rounds":
      return <Rounds rounds={scene.rounds} />;
    case "roundcard":
      return <RoundCard round={scene.round} promptCount={scene.promptCount} />;
    case "question":
      return <Question scene={scene} still={still} />;
    case "board":
      return <Board rows={scene.rows} />;
    case "podium":
      return <Podium scene={scene} />;
  }
}

function Swatch({ color }: { color: string }) {
  return <i className="swatch" style={{ "--team": color }} />;
}

function TeamName({ team }: { team: StageTeam }) {
  return <span className="tname" style={{ "--team": team.color }}>{team.name}</span>;
}

function Points({ round, className = "" }: { round: StageRound; className?: string }) {
  return (
    <span className={`pts ${className}`}>
      <span className="g">{signed(round.correctPoints)}</span> / <span className="r">{signed(round.wrongPoints)}</span> · steal{" "}
      <span className="g">{signed(round.stealPoints)}</span>
    </span>
  );
}

/** A scannable QR code for the join URL, drawn as one SVG path. */
function Qr({ value }: { value: string }) {
  const path = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
    let d = "";
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { d, size: modules.size };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${path.size} ${path.size}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for ${value}`}>
      <path d={path.d} fill="#000" />
    </svg>
  );
}

function Welcome({ scene }: { scene: Extract<StageScene, { kind: "welcome" }> }) {
  const checkedIn = scene.teams.filter((t) => t.checkedIn).length;
  return (
    <div className="center">
      <div className="stagger">
        <div className="kicker">{scene.kicker}</div>
        <h1 className={`title disp caps ${sizeFor(scene.title, 16, 28)}`}>{scene.title}</h1>
        <div className="join surf">
          <div className="qr"><Qr value={scene.joinUrl} /></div>
          <div><small>Teams, sign in on your phone</small><div className="url">{displayUrl(scene.joinUrl)}</div></div>
        </div>
        <div className={`chips ${scene.teams.length > 12 ? "many" : ""}`}>
          {scene.teams.map((t) => (
            <span key={t.id} className={`surf ${t.checkedIn ? "" : "off"}`}><Swatch color={t.color} />{t.name}</span>
          ))}
        </div>
        <div className="count">{checkedIn} of {scene.teams.length} teams checked in</div>
      </div>
    </div>
  );
}

function Rounds({ rounds }: { rounds: StageRound[] }) {
  return (
    <div className="center">
      <div className="stagger">
        <div className="kicker">Tonight</div>
        <h1 className="title disp caps" style={{ fontSize: "calc(110px * var(--dscale))" }}>
          {NUMBER_WORDS[rounds.length] ?? rounds.length} {rounds.length === 1 ? "round" : "rounds"}
        </h1>
        <div className={`rtiles ${rounds.length > 4 ? "many" : ""}`}>
          {rounds.map((r) => (
            <div key={r.id} className="rtile surf" style={{ "--rc": roundColor(r) }}>
              <div className="n">{pad(r.index + 1)}</div>
              <div className="nm">{r.name}</div>
              <Points round={r} />
            </div>
          ))}
        </div>
        <div className="rule">First to buzz answers. A wrong answer loses points and the next team in line can steal.</div>
      </div>
    </div>
  );
}

function RoundCard({ round, promptCount }: { round: StageRound; promptCount: number }) {
  return (
    <div className="scene" style={{ "--rc": roundColor(round) }}>
      <div className="band" />
      <div className="num disp">{pad(round.index + 1)}</div>
      <h2 className={`roundname disp caps ${sizeFor(round.name, 24, 32)}`}>{round.name}</h2>
      <div className="rules">
        <span className="surf">Correct <b className="g">{signed(round.correctPoints)}</b></span>
        <span className="surf">Wrong <b className={round.wrongPoints < 0 ? "r" : ""}>{signed(round.wrongPoints)}</b></span>
        <span className="surf">Steal <b className="g">{signed(round.stealPoints)}</b></span>
        {promptCount ? <span className="surf">{promptCount} {promptCount === 1 ? "question" : "questions"}</span> : null}
      </div>
    </div>
  );
}

function Question({ scene, still }: { scene: Extract<StageScene, { kind: "question" }>; still: boolean }) {
  const { prompt, round } = scene;
  return (
    <div className="scene" style={{ "--rc": roundColor(round) }}>
      <div className="topbar">
        <span className="rchip">{pad(round.index + 1)}</span>
        <span className="rname">{round.name}</span>
        <span>·</span>
        <span>Question {scene.number}{scene.number <= scene.total ? ` of ${scene.total}` : ""}</span>
        <span className="sp" />
        <Points round={round} className="surf" />
      </div>
      {prompt ? <PromptBody prompt={prompt} revealed={scene.revealed} /> : (
        <div className="center bigq">
          <div className="stagger">
            <div className="kicker">{round.name}</div>
            <h1 className="title disp caps">Question {scene.number}</h1>
          </div>
        </div>
      )}
      <Status scene={scene} />
      {scene.answering ? (
        <Splash key={scene.answering.buzzId} answering={scene.answering} round={round} still={still} />
      ) : scene.correct ? (
        <div key={scene.correct.buzzId} className="toast surf" style={{ "--team": scene.correct.team.color }}>
          <div className="bar" />
          <span className="team disp"><TeamName team={scene.correct.team} /></span>
          {scene.correct.points != null ? <span className={`delta ${scene.correct.points < 0 ? "r" : ""}`}>{signed(scene.correct.points)}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

function PromptBody({ prompt, revealed }: { prompt: NonNullable<Extract<StageScene, { kind: "question" }>["prompt"]>; revealed: boolean }) {
  const choice = prompt.options.length > 0;
  const size = shrinkWith(prompt.text.length, QUESTION_PX, FULL_SIZE_CHARS.question, MIN_TEXT_PX.question);
  const heading = <h2 className="disp" style={{ fontSize: `calc(${size}px * var(--dscale) * var(--fit))` }}>{prompt.text}</h2>;
  const box = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    // Layout offsets, not scrollHeight: the entrance animation moves children and would count as overflow.
    const overflows = () => Math.max(...Array.from(el.children, (c) => (c as HTMLElement).offsetTop + (c as HTMLElement).offsetHeight)) > el.clientHeight + 1;
    let k = 1;
    el.style.setProperty("--fit", "1");
    while (overflows() && k > MIN_FIT) {
      k = Math.max(MIN_FIT, k - FIT_STEP);
      el.style.setProperty("--fit", String(k));
    }
  }, []);
  useLayoutEffect(fit);
  useEffect(() => {
    document.fonts.addEventListener("loadingdone", fit);
    return () => document.fonts.removeEventListener("loadingdone", fit);
  }, [fit]);
  const answerSize = shrinkWith(prompt.answer.length, ANSWER_PX, FULL_SIZE_CHARS.answer, MIN_TEXT_PX.answer);
  const answer = !choice && revealed && prompt.answer ? (
    <div className="ans disp" style={{ fontSize: `calc(${answerSize}px * var(--dscale) * var(--fit))` }}><span className="k">✓</span>{prompt.answer}</div>
  ) : null;
  const options = choice ? <Options prompt={prompt} revealed={revealed} picture={prompt.image != null} /> : null;
  if (prompt.image) {
    return (
      <div ref={box} className={`q qimg stagger ${choice ? "" : "solo"}`}>
        {heading}
        <div className="shot">
          {/* eslint-disable-next-line @next/next/no-img-element -- private, staff-only picture */}
          <img src={`/api/images/${prompt.image}`} alt="" onLoad={fit} />
        </div>
        {options}
        {answer}
      </div>
    );
  }
  return <div ref={box} className="q stagger">{heading}{options}{answer}</div>;
}

function Options({ prompt, revealed, picture }: { prompt: { options: string[]; answer: string }; revealed: boolean; picture: boolean }) {
  const many = prompt.options.length > 4;
  const max = picture ? (many ? OPTION_PX.pictureMany : OPTION_PX.picture) : many ? OPTION_PX.many : OPTION_PX.roomy;
  const longest = Math.max(...prompt.options.map((o) => o.length));
  const size = shrinkWith(longest, max, FULL_SIZE_CHARS.option, MIN_TEXT_PX.option);
  return (
    <div className={`opts ${revealed ? "reveal" : ""} ${many ? "many" : ""}`} style={{ "--opt": `calc(${size}px * var(--fit))` }}>
      {prompt.options.map((o, i) => {
        const ok = o === prompt.answer;
        return (
          <div key={i} className={`opt surf ${ok ? "ok" : ""}`}>
            <span className="k">{revealed && ok ? "✓" : String.fromCharCode(65 + i)}</span>
            <span className="t">{o}</span>
          </div>
        );
      })}
    </div>
  );
}

const STATUS_LABEL = { open: "Buzzers open", locked: "Buzzers locked", closed: "Question closed" } as const;

function Status({ scene }: { scene: Extract<StageScene, { kind: "question" }> }) {
  const buzzed = scene.dots.filter((d) => d.buzzed).length;
  return (
    <div className="status">
      <span className={`pill surf ${scene.status === "open" ? "" : "locked"}`}><i />{STATUS_LABEL[scene.status]}</span>
      <span className="dots">
        {scene.dots.map((d) => <span key={d.id} className={d.buzzed ? "on" : ""} style={{ "--team": d.color }} />)}
      </span>
      <span>{buzzed ? `${buzzed} of ${scene.dots.length} buzzed` : scene.status === "open" ? "Waiting for the first buzz" : ""}</span>
    </div>
  );
}

/** The buzz moment: a full-screen card with the team's name, then a strip below the question. */
function Splash({ answering, round, still }: { answering: Answering; round: StageRound; still: boolean }) {
  const [docked, setDocked] = useState(still);
  useEffect(() => {
    if (still) return;
    const timer = setTimeout(() => setDocked(true), DOCK_AFTER_MS);
    return () => clearTimeout(timer);
  }, [still]);
  const { after } = answering;
  const eyebrow = answering.steal && after
    ? `Steal · ${after.team.name}${after.points != null ? ` ${signed(after.points)}` : ""}`
    : "First to buzz";
  return (
    <div className={`splash ${docked ? "dock" : ""}`} style={{ "--team": answering.team.color }}>
      <div className="card">
        <div className="bar" />
        <div className="eyebrow">{eyebrow}</div>
        <div className="team disp"><TeamName team={answering.team} /></div>
        <div className="sub">{answering.steal ? `For ${signed(round.stealPoints)}, your answer?` : "Your answer?"}</div>
        {answering.queue.length ? (
          <div className="queue">
            {answering.queue.slice(0, 5).map((q) => (
              <span key={q.team.id}><Swatch color={q.team.color} />{q.team.name}<em>+{(q.gapMs / 1000).toFixed(2)}s</em></span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Board({ rows }: { rows: Extract<StageScene, { kind: "board" }>["rows"] }) {
  const shown = rows.slice(0, BOARD_MAX);
  return (
    <>
      <div className="lbhead"><div className="kicker">Standings</div><h2 className="disp caps">Leaderboard</h2></div>
      <div className={`board stagger ${shown.length > BOARD_COLUMN ? "two" : ""}`}>
        {shown.map((r, i) => (
          <div key={r.id} className={`row surf ${i === 0 && r.score > 0 ? "first" : ""}`}>
            <span className="rk">{rows.filter((x) => x.score > r.score).length + 1}</span>
            <Swatch color={r.color} />
            <span>{r.name}</span>
            <span className={`sc ${r.score < 0 ? "r" : ""}`}>{r.score}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** Podium heights and colors by place; second stands left of first, third right. */
const STEPS = {
  1: { height: 420, background: "var(--accent)", color: "var(--onaccent)", order: 1 },
  2: { height: 300, background: "var(--r2)", color: "var(--onr)", order: 0 },
  3: { height: 220, background: "var(--r3)", color: "var(--onr)", order: 2 },
} as const;

function Podium({ scene }: { scene: Extract<StageScene, { kind: "podium" }> }) {
  return (
    <>
      <div className="center" style={{ placeItems: "start center", paddingTop: 96 }}>
        <div className="stagger">
          <div className="kicker">{scene.title} · That&apos;s a wrap</div>
          <h1 className="title disp caps" style={{ fontSize: "calc(124px * var(--dscale))" }}>Champions</h1>
        </div>
      </div>
      <div className="podium">
        {scene.places.map((p, i) => {
          const step = STEPS[p.place as 1 | 2 | 3];
          return (
            <div key={p.id} className="step" style={{ order: STEPS[(i + 1) as 1 | 2 | 3].order, "--team": p.color }}>
              <div className="who disp"><TeamName team={p} /></div>
              <div className="mem">{p.members.join(", ")}</div>
              <div className="blk" style={{ height: step.height, background: step.background, color: step.color }}>
                <span className="p">{p.place}</span>
                <small>{p.score} pts</small>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
