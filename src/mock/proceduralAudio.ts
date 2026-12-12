import type { ProceduralAudioId } from '../types/audio';
import { seeded } from '../lib/util';

/**
 * Mock sounds, synthesized sample by sample into plain Float32Arrays.
 * The result goes into a normal AudioBuffer, so the engine plays it
 * exactly like an imported file.
 */
export const MOCK_SAMPLE_RATE = 44100;
const SR = MOCK_SAMPLE_RATE;
const TAU = Math.PI * 2;

export interface ProceduralAudioDef {
  name: string;
  duration: number;
  loop: boolean;
  render: () => Float32Array;
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function buf(seconds: number) {
  return new Float32Array(Math.round(seconds * SR));
}

function normalize(d: Float32Array, peak = 0.9) {
  let max = 0;
  for (let i = 0; i < d.length; i++) max = Math.max(max, Math.abs(d[i]));
  if (max > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / max;
  return d;
}

function fadeEdges(d: Float32Array, ms = 4) {
  const n = Math.round((ms / 1000) * SR);
  for (let i = 0; i < n && i < d.length; i++) {
    const k = i / n;
    d[i] *= k;
    d[d.length - 1 - i] *= k;
  }
  return d;
}

function addKick(d: Float32Array, at: number, amp = 1) {
  const start = Math.round(at * SR);
  let ph = 0;
  for (let i = 0; i < SR * 0.45 && start + i < d.length; i++) {
    const t = i / SR;
    const f = 45 + 110 * Math.exp(-t * 30);
    ph += (TAU * f) / SR;
    d[start + i] += Math.sin(ph) * Math.exp(-t * 7) * amp;
  }
}

function addNoiseHit(d: Float32Array, at: number, decay: number, amp: number, rnd: () => number, hp = false) {
  const start = Math.round(at * SR);
  let prev = 0;
  for (let i = 0; i < SR * 0.4 && start + i < d.length; i++) {
    const t = i / SR;
    const n = rnd() * 2 - 1;
    const s = hp ? n - prev : n;
    prev = n;
    d[start + i] += s * Math.exp(-t * decay) * amp;
  }
}

const renderDrums = () => {
  const bpm = 100;
  const beat = 60 / bpm;
  const d = buf(beat * 8);
  const rnd = seeded(11);
  const kicks = [0, 1.5, 2.5, 4, 5.5, 6.75];
  const snares = [1, 3, 5, 7];
  kicks.forEach((b) => addKick(d, b * beat));
  snares.forEach((b) => {
    addNoiseHit(d, b * beat, 18, 0.55, rnd);
    addKick(d, b * beat, 0.15);
  });
  for (let b = 0; b < 8; b += 0.5) addNoiseHit(d, b * beat + (b % 1 ? 0.03 : 0), 90, b % 1 ? 0.18 : 0.26, rnd, true);
  return fadeEdges(normalize(d));
};

const renderChord = () => {
  const d = buf(5);
  const chord = [40, 47, 50, 54, 57, 62];
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const wow = 1 + 0.004 * Math.sin(TAU * 0.6 * t) + 0.002 * Math.sin(TAU * 5 * t);
    let s = 0;
    chord.forEach((m, k) => {
      const f = mtof(m) * wow * (1 + (k % 2 ? 0.003 : -0.003));
      const ph = (f * t) % 1;
      s += (Math.abs(ph * 4 - 2) - 1) * 0.6 + (ph * 2 - 1) * 0.15;
    });
    lp += 0.06 * (s - lp);
    const env = Math.min(1, t / 0.8) * Math.min(1, (5 - t) / 1.2);
    d[i] = lp * env;
  }
  return fadeEdges(normalize(d, 0.8), 10);
};

/* ------------------------------------------------------------------ */
/* Moog-style voice parts: soft (band-limited) oscillators, a 4-pole   */
/* ladder low-pass with resonance, and a little drive. Warm, round,    */
/* no fizzy top end.                                                   */
/* ------------------------------------------------------------------ */

/** Smooths the jump in a saw / square so the top end doesn't fizz (polyBLEP). */
function blep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

class Osc {
  ph: number;
  constructor(phase = 0) {
    this.ph = phase;
  }
  /** Advances one sample at `f` Hz. */
  private step(f: number): number {
    const dt = f / SR;
    this.ph += dt;
    if (this.ph >= 1) this.ph -= 1;
    return dt;
  }
  saw(f: number): number {
    const dt = this.step(f);
    return 2 * this.ph - 1 - blep(this.ph, dt);
  }
  square(f: number, pw = 0.5): number {
    const dt = this.step(f);
    const p = this.ph;
    return (p < pw ? 1 : -1) + blep(p, dt) - blep((p + 1 - pw) % 1, dt);
  }
  tri(f: number): number {
    this.step(f);
    return 1 - 4 * Math.abs(this.ph - 0.5);
  }
}

/** 4-pole ladder low-pass (24 dB/oct) with resonance 0..1 and soft saturation in the loop. */
class Ladder {
  private s = [0, 0, 0, 0];
  private y = 0;
  process(x: number, cutoff: number, res: number): number {
    const fc = Math.min(Math.max(cutoff, 20), SR * 0.42);
    const g = Math.tan((Math.PI * fc) / SR);
    const G = g / (1 + g);
    const k = res * 3.6;
    let u = Math.tanh(x - k * this.y);
    for (let i = 0; i < 4; i++) {
      const v = (u - this.s[i]) * G;
      const out = v + this.s[i];
      this.s[i] = out + v;
      u = out;
    }
    this.y = u;
    // resonance thins the low end; give some of it back
    return u * (1 + k * 0.45);
  }
}

const drive = (x: number, amount = 1.4) => Math.tanh(x * amount) / Math.tanh(amount);

/** Pink-ish noise (soft, no hiss). */
function pinkNoise(rnd: () => number) {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  return () => {
    const w = rnd() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    return (b0 + b1 + b2 + w * 0.1848) * 0.2;
  };
}

/** Slow evolving drone: detuned saws + sub, filter breathing open and closed (loops on 6 s). */
const renderDrone = () => {
  const len = 6;
  const d = buf(len);
  const o = [new Osc(0), new Osc(0.31), new Osc(0.67), new Osc(0.12)];
  const lad = new Ladder();
  const root = mtof(36);
  const fifth = mtof(43);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const breathe = 0.5 - 0.5 * Math.cos((TAU * t) / len); // 0 → 1 → 0 over the loop
    const wobble = Math.sin((TAU * t * 3) / len);
    const s =
      o[0].saw(root) * 0.5 +
      o[1].saw(root * 1.0045) * 0.5 +
      o[2].saw(fifth * 0.997) * 0.3 +
      o[3].square(root / 2) * 0.45;
    const cut = 180 + 720 * breathe * breathe + 60 * wobble;
    d[i] = drive(lad.process(s * 0.5, cut, 0.42), 1.6);
  }
  return fadeEdges(normalize(d, 0.85), 15);
};

/** Classic squelchy bass line: filter envelope per note, accents, glide (120 bpm, 4 s loop). */
const renderMoogBass = () => {
  const step = 0.25;
  const notes = [36, 36, 48, 36, 39, 36, 41, 43, 36, 36, 48, 36, 39, 43, 41, 34];
  const accent = [1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0];
  const slide = [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1];
  const d = buf(notes.length * step);
  const o1 = new Osc(0);
  const o2 = new Osc(0.5);
  const sub = new Osc(0.25);
  const lad = new Ladder();
  let freq = mtof(notes[0]);
  let amp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const n = Math.min(notes.length - 1, Math.floor(t / step));
    const tn = t - n * step;
    const target = mtof(notes[n]);
    // glide into slid notes, quick snap otherwise
    freq += (target - freq) * (slide[n] ? 1 - Math.exp(-1 / (0.045 * SR)) : 1 - Math.exp(-1 / (0.002 * SR)));
    const gate = slide[(n + 1) % notes.length] ? 1 : tn < step * 0.78 ? 1 : 0;
    const ampTarget = gate ? (accent[n] ? 1 : 0.8) : 0;
    amp += (ampTarget - amp) * (1 - Math.exp(-1 / ((gate ? 0.003 : 0.02) * SR)));
    const envT = slide[n] ? tn + step : tn; // slid notes don't re-pluck the filter
    const fenv = Math.exp(-envT * (accent[n] ? 7 : 11));
    const cut = 110 + (accent[n] ? 2100 : 1300) * fenv;
    const s = o1.saw(freq) * 0.55 + o2.saw(freq * 1.003) * 0.45 + sub.square(freq / 2) * 0.35;
    d[i] = drive(lad.process(s * 0.55, cut, accent[n] ? 0.62 : 0.5), 1.8) * amp;
  }
  return fadeEdges(normalize(d));
};

/** Mellow lead phrase: square + saw through a gentle filter, glide and late vibrato. */
const renderSoftLead = () => {
  const len = 3.2;
  const d = buf(len);
  const phrase: [number, number][] = [
    [67, 0],
    [70, 0.42],
    [72, 0.84],
    [75, 1.5],
    [74, 1.9],
    [72, 2.2],
  ];
  const o1 = new Osc(0);
  const o2 = new Osc(0.4);
  const vib = new Osc(0);
  const lad = new Ladder();
  let freq = mtof(phrase[0][0]);
  let noteStart = 0;
  let k = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    while (k + 1 < phrase.length && t >= phrase[k + 1][1]) {
      k++;
      noteStart = t;
    }
    freq += (mtof(phrase[k][0]) - freq) * (1 - Math.exp(-1 / (0.06 * SR)));
    const sinceNote = t - noteStart;
    const vibDepth = 0.006 * Math.min(1, Math.max(0, (sinceNote - 0.18) / 0.3));
    const f = freq * (1 + vibDepth * vib.tri(5.4));
    const amp = Math.min(1, t / 0.03) * Math.min(1, Math.max(0, (len - t) / 0.7));
    const cut = 700 + 900 * Math.exp(-sinceNote * 4) + 300 * amp;
    const s = o1.square(f, 0.38) * 0.6 + o2.saw(f * 0.5) * 0.35;
    d[i] = drive(lad.process(s * 0.5, cut, 0.3), 1.3) * amp;
  }
  return fadeEdges(normalize(d, 0.85), 10);
};

/** Resonant "bwop" plucks: an arpeggio where every note squelches through the filter. */
const renderFilterBlips = () => {
  const step = 0.125;
  const pattern = [48, 55, 60, 63, 67, 63, 60, 55, 46, 53, 58, 62, 65, 62, 58, 53];
  const d = buf(pattern.length * step);
  const o = new Osc(0);
  const lad = new Ladder();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const n = Math.min(pattern.length - 1, Math.floor(t / step));
    const tn = t - n * step;
    const f = mtof(pattern[n]);
    const peak = n % 4 === 0 ? 2400 : 1500;
    const cut = 140 + peak * Math.exp(-tn * 26);
    const amp = Math.min(1, tn * 600) * Math.exp(-tn * 9);
    d[i] = drive(lad.process(o.square(f, 0.45) * 0.5, cut, 0.78), 1.5) * amp;
  }
  return fadeEdges(normalize(d, 0.85));
};

/** Wind from the noise generator: soft noise through a resonant filter sweeping slowly (loops on 6 s). */
const renderNoiseSweep = () => {
  const len = 6;
  const d = buf(len);
  const noise = pinkNoise(seeded(41));
  const lad = new Ladder();
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const sweep = 0.5 - 0.5 * Math.cos((TAU * t) / len);
    const gust = 0.5 - 0.5 * Math.cos((TAU * t * 3) / len);
    const cut = 260 + 1100 * sweep + 250 * gust;
    d[i] = lad.process(noise() * 1.2, cut, 0.72);
  }
  return fadeEdges(normalize(d, 0.75), 30);
};

export const proceduralAudios: Record<ProceduralAudioId, ProceduralAudioDef> = {
  'low-drone': { name: 'low_drone', duration: 6, loop: true, render: renderDrone },
  'moog-bass': { name: 'moog_bass', duration: 4, loop: true, render: renderMoogBass },
  'drum-loop': { name: 'drum_loop', duration: 4.8, loop: true, render: renderDrums },
  'soft-lead': { name: 'soft_lead', duration: 3.2, loop: false, render: renderSoftLead },
  'filter-blips': { name: 'filter_blips', duration: 2, loop: false, render: renderFilterBlips },
  'tape-chord': { name: 'tape_chord', duration: 5, loop: false, render: renderChord },
  'noise-sweep': { name: 'noise_sweep', duration: 6, loop: true, render: renderNoiseSweep },
};
