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

const renderTrain = () => {
  const d = buf(6);
  const rnd = seeded(3);
  let brown = 0;
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    brown = (brown + (rnd() * 2 - 1) * 0.02) * 0.995;
    lp += 0.04 * ((rnd() * 2 - 1) - lp);
    const swell = 0.6 + 0.4 * Math.sin((t / 6) * Math.PI);
    d[i] = (brown * 3 + lp * 0.3) * swell;
  }
  // wheel clacks: pairs every 0.9 s
  for (let t = 0.2; t < 6; t += 0.9) {
    addNoiseHit(d, t, 60, 0.6, rnd);
    addNoiseHit(d, t + 0.12, 60, 0.45, rnd);
  }
  return fadeEdges(normalize(d), 20);
};

const renderBass = () => {
  const bpm = 120;
  const step = 60 / bpm / 2;
  const notes = [28, 28, 40, 28, 31, 28, 33, 35, 28, 28, 40, 28, 31, 33, 31, 26];
  const d = buf(notes.length * step);
  let lp = 0;
  notes.forEach((m, n) => {
    const f = mtof(m);
    const start = Math.round(n * step * SR);
    let ph = 0;
    for (let i = 0; i < step * SR; i++) {
      const t = i / SR;
      ph = (ph + f / SR) % 1;
      const saw = ph * 2 - 1;
      const sq = ph < 0.5 ? 1 : -1;
      const cutoff = 0.02 + 0.25 * Math.exp(-t * 18);
      lp += cutoff * ((saw * 0.7 + sq * 0.3) - lp);
      const env = Math.min(1, t * 400) * Math.exp(-t * 3);
      d[start + i] = lp * env;
    }
  });
  return fadeEdges(normalize(d));
};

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

const renderBell = () => {
  const d = buf(3.2);
  const notes = [76, 79, 83, 88];
  notes.forEach((m, n) => {
    const f = mtof(m);
    const start = Math.round(n * 0.32 * SR);
    for (let i = 0; start + i < d.length; i++) {
      const t = i / SR;
      const env = Math.exp(-t * 2.2);
      const mod = Math.sin(TAU * f * 3.5 * t) * 2.2 * Math.exp(-t * 6);
      d[start + i] += Math.sin(TAU * f * t + mod) * env * 0.5 + Math.sin(TAU * f * 2.76 * t) * env * env * 0.15;
    }
  });
  return fadeEdges(normalize(d), 10);
};

const renderBlips = () => {
  const d = buf(2);
  const rnd = seeded(21);
  let t = 0;
  while (t < 1.9) {
    const len = 0.03 + rnd() * 0.12;
    const f = 200 + Math.floor(rnd() * 12) * 140;
    const start = Math.round(t * SR);
    for (let i = 0; i < len * SR && start + i < d.length; i++) {
      const ph = ((i * f) / SR) % 1;
      d[start + i] = (ph < 0.5 ? 0.6 : -0.6) * (1 - i / (len * SR));
    }
    t += len + rnd() * 0.08;
  }
  // bitcrush: 4-bit and sample-and-hold
  let hold = 0;
  for (let i = 0; i < d.length; i++) {
    if (i % 6 === 0) hold = Math.round(d[i] * 8) / 8;
    d[i] = hold;
  }
  return fadeEdges(normalize(d, 0.75));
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

const renderRain = () => {
  const d = buf(6);
  const rnd = seeded(41);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const n = rnd() * 2 - 1;
    lp += 0.3 * (n - lp);
    d[i] = (n - lp) * 0.25;
  }
  for (let k = 0; k < 90; k++) {
    const at = rnd() * 5.9;
    const f = 1800 + rnd() * 2400;
    const start = Math.round(at * SR);
    for (let i = 0; i < 0.02 * SR && start + i < d.length; i++) {
      d[start + i] += Math.sin((TAU * f * i) / SR) * Math.exp(-(i / SR) * 300) * (0.3 + rnd() * 0.4);
    }
  }
  return fadeEdges(normalize(d, 0.7), 30);
};

export const proceduralAudios: Record<ProceduralAudioId, ProceduralAudioDef> = {
  'train-noise': { name: 'train_noise', duration: 6, loop: true, render: renderTrain },
  'synth-bass': { name: 'synth_bass', duration: 4, loop: true, render: renderBass },
  'drum-loop': { name: 'drum_loop', duration: 4.8, loop: true, render: renderDrums },
  'crystal-bell': { name: 'crystal_bell', duration: 3.2, loop: false, render: renderBell },
  'glitch-blips': { name: 'glitch_blips', duration: 2, loop: false, render: renderBlips },
  'tape-chord': { name: 'tape_chord', duration: 5, loop: false, render: renderChord },
  'rain-hiss': { name: 'rain_hiss', duration: 6, loop: true, render: renderRain },
};
