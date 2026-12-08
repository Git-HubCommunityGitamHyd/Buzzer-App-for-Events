// Buzzer sounds, synthesized with the Web Audio API so there are no audio files to load.
// Browsers only allow audio after a user gesture, so call unlockAudio() from a tap handler.

let ctx: AudioContext | null = null;

/** Buzzer sounds play for at least this long so they carry across a noisy hall. */
const MIN_BUZZ_SECONDS = 1.5;
const REPEAT_GAP_SECONDS = 0.06;

/** Start-time offset while scheduling a repeated sound; 0 outside playBuzzer. */
let offset = 0;
const now = (ac: AudioContext) => ac.currentTime + offset;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function unlockAudio() {
  audio();
}

type Voice = { type: OscillatorType; from: number; to?: number; start?: number; dur: number; gain?: number };

function tone(ac: AudioContext, out: AudioNode, v: Voice) {
  const t0 = now(ac) + (v.start ?? 0);
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = v.type;
  osc.frequency.setValueAtTime(v.from, t0);
  if (v.to) osc.frequency.exponentialRampToValueAtTime(v.to, t0 + v.dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v.gain ?? 0.3, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + v.dur);
  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + v.dur + 0.05);
  return osc;
}

function noise(ac: AudioContext, out: AudioNode, dur: number, gain: number) {
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ac.createBufferSource();
  const g = ac.createGain();
  g.gain.value = gain;
  src.buffer = buffer;
  src.connect(g).connect(out);
  src.start(now(ac));
}

const PLAYERS: Record<"classic" | "horn" | "laser" | "boing" | "coin" | "duck" | "drum", (ac: AudioContext, out: AudioNode) => void> = {
  classic: (ac, out) => {
    tone(ac, out, { type: "square", from: 146, dur: 1.6, gain: 0.3 });
    tone(ac, out, { type: "sawtooth", from: 151, dur: 1.6, gain: 0.24 });
  },
  // Stadium air horn: two short blasts and a long one.
  horn: (ac, out) => {
    const filter = bandpass(ac, out, 1400, 0.7);
    for (const [start, dur] of [[0, 0.16], [0.2, 0.16], [0.4, 1.15]]) {
      for (const f of [440, 449, 554]) tone(ac, filter, { type: "sawtooth", from: f, start, dur, gain: 0.16 });
    }
  },
  laser: (ac, out) => {
    tone(ac, out, { type: "square", from: 1800, to: 140, dur: 0.38, gain: 0.16 });
  },
  boing: (ac, out) => {
    const osc = tone(ac, out, { type: "sine", from: 110, to: 520, dur: 0.6, gain: 0.4 });
    const lfo = ac.createOscillator();
    const depth = ac.createGain();
    lfo.frequency.value = 14;
    depth.gain.value = 40;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(now(ac));
    lfo.stop(now(ac) + 0.65);
  },
  coin: (ac, out) => {
    tone(ac, out, { type: "square", from: 988, dur: 0.09, gain: 0.14 });
    tone(ac, out, { type: "square", from: 1319, start: 0.08, dur: 0.38, gain: 0.14 });
  },
  duck: (ac, out) => {
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1100;
    filter.Q.value = 3;
    filter.connect(out);
    tone(ac, filter, { type: "sawtooth", from: 620, to: 420, dur: 0.16, gain: 0.7 });
    tone(ac, filter, { type: "sawtooth", from: 640, to: 400, start: 0.2, dur: 0.2, gain: 0.7 });
  },
  drum: (ac, out) => {
    tone(ac, out, { type: "sine", from: 160, to: 45, dur: 0.45, gain: 0.8 });
    noise(ac, out, 0.25, 0.35);
  },
};

function bandpass(ac: AudioContext, out: AudioNode, freq: number, q: number) {
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(out);
  return f;
}

/** Wobbles an oscillator's pitch with an LFO (vibrato, flutter). */
function wobble(ac: AudioContext, osc: OscillatorNode, rate: number, depth: number, dur: number, start = 0) {
  const lfo = ac.createOscillator();
  const g = ac.createGain();
  lfo.frequency.value = rate;
  g.gain.value = depth;
  lfo.connect(g).connect(osc.frequency);
  lfo.start(now(ac) + start);
  lfo.stop(now(ac) + start + dur + 0.05);
}

const FUNNY: Record<string, (ac: AudioContext, out: AudioNode) => void> = {
  fart: (ac, out) => {
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 420;
    low.connect(out);
    const osc = tone(ac, low, { type: "sawtooth", from: 95, to: 55, dur: 0.75, gain: 0.9 });
    // Irregular flutter is what sells it: step the pitch around randomly.
    const t0 = now(ac);
    for (let t = 0; t < 0.7; t += 0.025) osc.frequency.setValueAtTime(55 + Math.random() * 60 * (1 - t), t0 + t);
    noise(ac, low, 0.5, 0.25);
  },
  honk: (ac, out) => {
    const filter = bandpass(ac, out, 900, 2);
    for (const start of [0, 0.22]) {
      tone(ac, filter, { type: "square", from: 420, to: 380, start, dur: 0.18, gain: 0.5 });
      tone(ac, filter, { type: "square", from: 425, to: 384, start, dur: 0.18, gain: 0.4 });
    }
  },
  trombone: (ac, out) => {
    const low = ac.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 1200;
    low.connect(out);
    const notes: [number, number, number][] = [[294, 0, 0.32], [277, 0.36, 0.32], [262, 0.72, 0.32], [247, 1.08, 0.9]];
    for (const [f, start, dur] of notes) {
      const osc = tone(ac, low, { type: "sawtooth", from: f, start, dur, gain: 0.22 });
      if (dur > 0.5) wobble(ac, osc, 6, 6, dur, start);
    }
  },
  whistle: (ac, out) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    const t0 = now(ac);
    osc.type = "sine";
    osc.frequency.setValueAtTime(500, t0);
    osc.frequency.exponentialRampToValueAtTime(1800, t0 + 0.35);
    osc.frequency.exponentialRampToValueAtTime(700, t0 + 0.75);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + 0.85);
    wobble(ac, osc, 9, 25, 0.8);
  },
  chicken: (ac, out) => {
    const filter = bandpass(ac, out, 1800, 4);
    const osc = tone(ac, filter, { type: "sawtooth", from: 900, to: 2400, dur: 0.22, gain: 0.9 });
    osc.frequency.exponentialRampToValueAtTime(1100, now(ac) + 0.55);
    tone(ac, filter, { type: "sawtooth", from: 2300, to: 1000, start: 0.22, dur: 0.38, gain: 0.7 });
  },
  meow: (ac, out) => {
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 5;
    const t0 = now(ac);
    filter.frequency.setValueAtTime(700, t0);
    filter.frequency.linearRampToValueAtTime(1600, t0 + 0.25);
    filter.frequency.linearRampToValueAtTime(800, t0 + 0.6);
    filter.connect(out);
    const osc = tone(ac, filter, { type: "sawtooth", from: 520, to: 420, dur: 0.65, gain: 0.9 });
    osc.frequency.setValueAtTime(520, t0);
    osc.frequency.linearRampToValueAtTime(700, t0 + 0.2);
    osc.frequency.linearRampToValueAtTime(430, t0 + 0.65);
  },
  cowbell: (ac, out) => {
    const filter = bandpass(ac, out, 800, 1.5);
    tone(ac, filter, { type: "square", from: 540, dur: 0.5, gain: 0.35 });
    tone(ac, filter, { type: "square", from: 800, dur: 0.5, gain: 0.35 });
  },
};

/** Natural length of each sound in seconds; shorter ones repeat to reach MIN_BUZZ_SECONDS. */
const LENGTH: Record<string, number> = {
  classic: 1.6, horn: 1.55, trombone: 2, fart: 0.75, duck: 0.42, honk: 0.4, chicken: 0.6, meow: 0.65,
  whistle: 0.85, boing: 0.65, cowbell: 0.5, laser: 0.38, coin: 0.46, drum: 0.45,
};

/** Compressor plus makeup gain: as loud as possible without clipping. */
function loudOutput(ac: AudioContext) {
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -20;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  const makeup = ac.createGain();
  makeup.gain.value = 2.2;
  comp.connect(makeup).connect(ac.destination);
  return comp;
}

export function playBuzzer(id: string) {
  if (id === "silent") return;
  const ac = audio();
  if (!ac) return;
  const key = FUNNY[id] || id in PLAYERS ? id : "classic";
  const play = FUNNY[key] ?? PLAYERS[key as keyof typeof PLAYERS];
  const length = LENGTH[key] ?? MIN_BUZZ_SECONDS;
  const out = loudOutput(ac);
  try {
    for (offset = 0; offset < MIN_BUZZ_SECONDS; offset += length + REPEAT_GAP_SECONDS) play(ac, out);
  } finally {
    offset = 0;
  }
}

/** Short cues for the scorer and teams: rising for correct, falling for wrong. */
export function playCue(kind: "correct" | "wrong") {
  const ac = audio();
  if (!ac) return;
  if (kind === "correct") {
    tone(ac, ac.destination, { type: "triangle", from: 660, dur: 0.12, gain: 0.25 });
    tone(ac, ac.destination, { type: "triangle", from: 990, start: 0.1, dur: 0.25, gain: 0.25 });
  } else {
    tone(ac, ac.destination, { type: "square", from: 220, to: 110, dur: 0.4, gain: 0.12 });
  }
}
