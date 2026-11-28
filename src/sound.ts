// The score. A clip has a tempo and a key; its soundtrack is music written on that grid: an optional groove that
// shutterjs plays for you, plus hits you place on the moments that matter, each one an instrument playing a note of
// the key. Melodic hits feed a tempo-synced ping-pong echo. Voice and music files are mixed on top, and the groove
// and music step back while someone is talking. Deterministic: the same spec always gives the same samples.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SR = 48000;
const TAU = Math.PI * 2;

export type Instrument = 'kick' | 'snare' | 'clap' | 'hat' | 'open' | 'pluck' | 'bell' | 'bass' | 'stab' | 'riser';

export const INSTRUMENTS: readonly Instrument[] = ['kick', 'snare', 'clap', 'hat', 'open', 'pluck', 'bell', 'bass', 'stab', 'riser'];

const PITCHED = new Set<Instrument>(['pluck', 'bell', 'bass', 'stab', 'riser']);
const OCTAVE: Partial<Record<Instrument, number>> = { pluck: 5, bell: 5, bass: 2, stab: 4, riser: 3 };

export interface Hit {
  /** seconds; or give `beat` instead */
  at?: number;
  /** beats from the start of the clip (0 is the first downbeat); wins over `at` */
  beat?: number;
  play: Instrument;
  /** scale degree in the key: 1 is the root, 8 the root an octave up, 0 and below go down. Pitched instruments only. */
  note?: number;
  /** shifts the instrument's usual octave */
  octave?: number;
  /** 0 to 1; default 0.7 */
  vel?: number;
  /** -1 left to 1 right; default 0 */
  pan?: number;
  /** length in beats for bass, stab and riser (a riser ends on `at + len`); default 1, riser 4 */
  len?: number;
}

export type GrooveStyle = 'pulse' | 'four' | 'half' | 'broken';

export interface Groove {
  style: GrooveStyle;
  /** 0 to 1; default 0.5 */
  gain?: number;
  /** beats where the groove starts and stops; default the whole clip */
  from?: number;
  to?: number;
  /** [fromBeat, toBeat] stretches where the groove drops out: a breath before a reveal */
  rest?: [number, number][];
  /** one scale degree per bar for the bass to follow; default 1 5 6 4 (major) or 1 6 3 7 (minor) */
  chords?: number[];
}

export interface VoiceClip {
  /** seconds */
  at: number;
  file: string;
  gain?: number;
}

export interface MusicBed {
  file: string;
  /** default 0.25 */
  gain?: number;
  /** how far the music drops under the voice, 0 to 1; default 0.6 */
  duck?: number;
  /** start this many seconds into the file */
  from?: number;
}

export interface SoundSpec {
  /** beats per minute; default the scene's tempo, else 120 */
  tempo?: number;
  /** 'C', 'F#', 'Bb', 'Am', 'C#m'...; default 'C' */
  key?: string;
  /** a backing groove shutterjs plays on the grid */
  groove?: GrooveStyle | Groove;
  hits?: Hit[];
  voice?: VoiceClip[];
  music?: MusicBed;
  /** how much of the melodic hits goes to the ping-pong echo, 0 to 1; default 0.25 */
  echo?: number;
}

// ---------------------------------------------------------------------------------------------------- grid and key

export interface Grid {
  tempo: number;
  /** seconds per beat */
  spb: number;
  /** seconds at beat n */
  beat(n: number): number;
  /** seconds at the start of bar n (bar 0 is the first), 4 beats to a bar */
  bar(n: number): number;
  /** the beat at time t (fractional) */
  at(t: number): number;
  /** t moved to the nearest 1/div of a beat */
  snap(t: number, div?: number): number;
}

/** The clip's grid: where beats and bars fall in seconds. `offset` moves beat 0 later. */
export function grid(tempo = 120, offset = 0): Grid {
  if (!(tempo > 0)) throw new Error('tempo must be positive');
  const spb = 60 / tempo;
  return {
    tempo, spb,
    beat: n => offset + n * spb,
    bar: n => offset + n * 4 * spb,
    at: t => (t - offset) / spb,
    snap: (t, div = 1) => offset + (Math.round(((t - offset) / spb) * div) / div) * spb,
  };
}

const NOTE_NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

export interface Key {
  root: number;
  minor: boolean;
  /** frequency of scale degree `degree` in octave `octave` */
  freq(degree: number, octave: number): number;
}

export function parseKey(name = 'C'): Key {
  const m = /^([A-Ga-g])([#b]?)(m|min|minor)?$/.exec(name.trim());
  if (!m) throw new Error(`unknown key "${name}": use a note and an optional m, like "D", "F#m", "Bb"`);
  const root = (NOTE_NAMES[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const minor = !!m[3];
  const scale = minor ? MINOR : MAJOR;
  return {
    root, minor,
    freq(degree, octave) {
      const d = Math.round(degree) - 1;
      const step = ((d % 7) + 7) % 7;
      const oct = Math.floor(d / 7);
      const midi = 12 * (octave + 1 + oct) + root + scale[step];
      return 440 * 2 ** ((midi - 69) / 12);
    },
  };
}

// ---------------------------------------------------------------------------------------------------- instruments

function rng(seed: number): () => number {
  let a = (seed * 0x9e3779b1) >>> 0 || 7;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return (((x ^ (x >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
}

type BiquadKind = 'lp' | 'hp' | 'bp';

/** RBJ biquad, fixed corner, in place. */
function biquad(x: Float32Array, kind: BiquadKind, f: number, q = 0.707): Float32Array {
  const w = (TAU * Math.min(f, SR * 0.45)) / SR;
  const cs = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (kind === 'lp') [b0, b1, b2] = [(1 - cs) / 2, 1 - cs, (1 - cs) / 2];
  else if (kind === 'hp') [b0, b1, b2] = [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2];
  else [b0, b1, b2] = [al, 0, -al];
  const a0 = 1 + al;
  const a1 = -2 * cs;
  const a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = (b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    x[i] = y0;
  }
  return x;
}

/** A ladder-ish low-pass whose cutoff follows `cut(u)` (u = 0..1 through the sound), in place. */
function sweepLow(x: Float32Array, cut: (u: number) => number): Float32Array {
  let a = 0, b = 0;
  for (let i = 0; i < x.length; i++) {
    const g = 1 - Math.exp((-TAU * Math.min(cut(i / x.length), SR * 0.4)) / SR);
    a += g * (x[i] - a);
    b += g * (a - b);
    x[i] = b;
  }
  return x;
}

const buf = (seconds: number) => new Float32Array(Math.max(1, Math.round(seconds * SR)));

function fadeEdges(x: Float32Array, ms = 2): Float32Array {
  const n = Math.min(x.length >> 1, Math.round((ms / 1000) * SR));
  for (let i = 0; i < n; i++) {
    x[i] *= i / n;
    x[x.length - 1 - i] *= i / n;
  }
  return x;
}

/** A band-limited-enough sawtooth: PolyBLEP. */
function saw(x: Float32Array, freq: (t: number) => number, gain = 1, phase0 = 0): void {
  let ph = phase0;
  for (let i = 0; i < x.length; i++) {
    const dt = freq(i / SR) / SR;
    ph += dt;
    if (ph >= 1) ph -= 1;
    let v = 2 * ph - 1;
    if (ph < dt) { const k = ph / dt; v -= k + k - k * k - 1; }
    else if (ph > 1 - dt) { const k = (ph - 1) / dt; v -= k * k + k + k + 1; }
    x[i] += v * gain;
  }
}

/** One instrument hit as mono samples. `f` is the note's frequency for pitched instruments, `spb` seconds per beat. */
export interface VoiceOptions {
  /** the note's frequency, Hz */
  f?: number;
  vel?: number;
  /** beats */
  len?: number;
  /** seconds per beat */
  spb?: number;
  seed?: number;
  /** stab only: the chord's third and fifth as ratios of f */
  third?: number;
  fifth?: number;
}

export function voice(play: Instrument, o: VoiceOptions = {}): Float32Array {
  const vel = o.vel ?? 0.7;
  const spb = o.spb ?? 0.5;
  const f = o.f ?? 220;
  const r = rng((o.seed ?? 1) * 31 + INSTRUMENTS.indexOf(play));
  switch (play) {
    case 'kick': {
      const x = buf(0.42);
      let ph = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        ph += (TAU * (46 + 120 * Math.exp(-t * 32))) / SR;
        x[i] = Math.sin(ph) * Math.exp(-t * 7) + (t < 0.004 ? r() * 0.35 * (1 - t / 0.004) : 0);
      }
      for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.6) * vel;
      return fadeEdges(x, 1);
    }
    case 'snare': {
      const tone = buf(0.24);
      const nz = buf(0.24);
      for (let i = 0; i < nz.length; i++) nz[i] = r();
      biquad(nz, 'hp', 1400);
      for (let i = 0; i < tone.length; i++) {
        const t = i / SR;
        tone[i] = Math.sin(TAU * 185 * t) * Math.exp(-t * 28) * 0.55 + nz[i] * Math.exp(-t * 15) * 0.8;
        tone[i] *= vel;
      }
      return fadeEdges(tone, 1);
    }
    case 'clap': {
      const x = buf(0.3);
      for (let i = 0; i < x.length; i++) x[i] = r();
      biquad(x, 'bp', 1150, 1.1);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        let e = 0;
        for (const s of [0, 0.011, 0.023]) if (t >= s) e = Math.max(e, Math.exp(-(t - s) * 190));
        if (t >= 0.031) e = Math.max(e, 0.85 * Math.exp(-(t - 0.031) * 21));
        x[i] *= e * vel * 2.2;
      }
      return fadeEdges(x, 1);
    }
    case 'hat':
    case 'open': {
      const x = buf(play === 'hat' ? 0.07 : 0.4);
      for (let i = 0; i < x.length; i++) x[i] = r();
      biquad(x, 'hp', 7200, 0.9);
      const d = play === 'hat' ? 65 : 8;
      for (let i = 0; i < x.length; i++) x[i] *= Math.exp(-(i / SR) * d) * vel * 0.9;
      return fadeEdges(x, 1);
    }
    case 'pluck': {
      // Karplus-Strong: a burst of noise in a delay line the length of one period, averaged on every pass
      const x = buf(Math.min(1.6, Math.max(0.35, (o.len ?? 1) * spb * 2)));
      const n = Math.max(2, Math.round(SR / f));
      const line = new Float32Array(n);
      let lp = 0;
      for (let i = 0; i < n; i++) line[i] = lp = lp * 0.55 + r() * 0.45;
      for (let i = 0, k = 0; i < x.length; i++, k = (k + 1) % n) {
        const next = line[(k + 1) % n];
        const y = line[k];
        x[i] = y;
        line[k] = 0.4985 * (y + next);
      }
      for (let i = 0; i < x.length; i++) x[i] *= vel * 1.6 * (i > x.length - 480 ? (x.length - i) / 480 : 1);
      return biquad(fadeEdges(x, 1), 'hp', 90);
    }
    case 'bell': {
      // two-operator FM: a modulator at 3.5x the note, its depth falling, gives the struck-metal partials
      const x = buf(1.8);
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        const idx = 3.2 * Math.exp(-t * 5);
        x[i] = Math.sin(TAU * f * t + idx * Math.sin(TAU * f * 3.5 * t)) * Math.exp(-t * 2.4) * vel * 0.55;
      }
      return fadeEdges(x, 3);
    }
    case 'bass': {
      const hold = (o.len ?? 1) * spb;
      const x = buf(hold + 0.08);
      saw(x, () => f, 0.5);
      saw(x, () => f * 1.004, 0.5, 0.3);
      sweepLow(x, u => 220 + 1600 * Math.exp(-u * hold * 9));
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        const env = Math.min(1, t / 0.004) * (t > hold ? Math.max(0, 1 - (t - hold) / 0.08) : 1);
        x[i] = Math.tanh(x[i] * 2.2 * env) * vel * 0.75;
      }
      return fadeEdges(x, 1);
    }
    case 'stab': {
      // a triad on the degree: root, third and fifth of the scale, two detuned saws each
      const hold = Math.min(0.6, (o.len ?? 1) * spb);
      const x = buf(hold + 0.25);
      const ratios = [1, o.third ?? 1.26, o.fifth ?? 1.498];
      for (const k of ratios) {
        saw(x, () => f * k * 0.997, 0.18);
        saw(x, () => f * k * 1.003, 0.18, 0.5);
      }
      sweepLow(x, u => 500 + 4200 * Math.exp(-u * 6));
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        x[i] *= Math.min(1, t / 0.003) * (t > hold ? Math.exp(-(t - hold) * 18) : 1) * vel;
      }
      return fadeEdges(x, 1);
    }
    case 'riser': {
      // three detuned saws climbing an octave while the filter opens: arrives on its last sample
      const dur = (o.len ?? 4) * spb;
      const x = buf(dur);
      const fr = (t: number) => f * 2 ** (t / dur) ** 2;
      saw(x, t => fr(t) * 0.993, 0.3);
      saw(x, t => fr(t), 0.3, 0.33);
      saw(x, t => fr(t) * 1.007, 0.3, 0.66);
      sweepLow(x, u => 300 + 7000 * u ** 2.5);
      for (let i = 0; i < x.length; i++) x[i] *= (i / x.length) ** 1.8 * vel;
      return fadeEdges(x, 4);
    }
  }
}

// ---------------------------------------------------------------------------------------------------- the groove

const PATTERNS: Record<GrooveStyle, Record<string, number[]>> = {
  // sixteenth steps in a bar; bass steps are where the bass note starts
  pulse: { kick: [0, 4, 8, 12], hat: [2, 6, 10, 14], bass: [0, 8] },
  four: { kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10], open: [14], bass: [2, 6, 10, 14] },
  half: { kick: [0, 10], snare: [8], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [0] },
  broken: { kick: [0, 7, 10], snare: [4, 12], hat: [0, 2, 3, 6, 8, 11, 14], bass: [0, 7, 10] },
};
const BASS_LEN: Record<GrooveStyle, number> = { pulse: 1.8, four: 0.45, half: 3.5, broken: 0.6 };
const LEVEL: Record<string, number> = { kick: 0.85, snare: 0.55, clap: 0.5, hat: 0.3, open: 0.2, bass: 0.6 };

/** The hits the groove plays, on the grid, with times in seconds. */
export function grooveHits(spec: SoundSpec, duration: number): (Hit & { at: number; vel: number })[] {
  const g0 = spec.groove;
  if (!g0) return [];
  const g: Groove = typeof g0 === 'string' ? { style: g0 } : g0;
  const pat = PATTERNS[g.style];
  if (!pat) throw new Error(`unknown groove "${g.style}": use pulse, four, half or broken`);
  const grd = grid(spec.tempo ?? 120);
  const key = parseKey(spec.key);
  const chords = g.chords ?? (key.minor ? [1, 6, 3, 7] : [1, 5, 6, 4]);
  const from = g.from ?? 0;
  const to = Math.min(g.to ?? Infinity, grd.at(duration));
  const gain = g.gain ?? 0.5;
  const out: (Hit & { at: number; vel: number })[] = [];
  const bars = Math.ceil(to / 4);
  for (let b = 0; b < bars; b++) {
    for (const [play, steps] of Object.entries(pat)) {
      for (const s of steps) {
        const beat = b * 4 + s / 4;
        if (beat < from || beat >= to) continue;
        if (g.rest?.some(([a, z]) => beat >= a && beat < z)) continue;
        // a little life: off-beat hats softer than on-beat ones, deterministic
        const accent = play === 'hat' ? (s % 4 === 2 ? 1 : 0.7) : 1;
        const len = play === 'bass' ? Math.min(BASS_LEN[g.style], to - beat) : undefined;
        out.push({ at: grd.beat(beat), play: play as Instrument, vel: LEVEL[play] * accent * gain * 2, note: chords[b % chords.length], len });
      }
    }
  }
  return out;
}

/** Every onset in the score, in seconds: the hits and the groove's kicks and snares. For checks. */
export function scoreOnsets(spec: SoundSpec, duration: number): number[] {
  const grd = grid(spec.tempo ?? 120);
  const hits = (spec.hits ?? []).map(h => hitTime(h, grd) + (h.play === 'riser' ? (h.len ?? 4) * grd.spb : 0));
  const groove = grooveHits(spec, duration).filter(h => h.play === 'kick' || h.play === 'snare' || h.play === 'clap').map(h => h.at);
  return [...hits, ...groove].sort((a, b) => a - b);
}

const hitTime = (h: Hit, g: Grid) => (h.beat !== undefined ? g.beat(h.beat) : (h.at ?? 0));

// ---------------------------------------------------------------------------------------------------- mixing

function decode(file: string, from = 0): [Float32Array, Float32Array] {
  const args = ['-v', 'error'];
  if (from > 0) args.push('-ss', String(from));
  args.push('-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-');
  const r = spawnSync('ffmpeg', args, { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`could not read audio ${file}: ${r.stderr?.toString().trim()}`);
  const raw = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength >> 2);
  const n = raw.length >> 1;
  const l = new Float32Array(n);
  const rr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    l[i] = raw[2 * i];
    rr[i] = raw[2 * i + 1];
  }
  return [l, rr];
}

class Bus {
  L: Float32Array;
  R: Float32Array;
  constructor(public n: number) {
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
  }
  put(s: Float32Array, at: number, gain: number, pan = 0): void {
    const p = Math.max(-1, Math.min(1, pan));
    const gl = gain * Math.cos(((p + 1) * Math.PI) / 4) * Math.SQRT2;
    const gr = gain * Math.sin(((p + 1) * Math.PI) / 4) * Math.SQRT2;
    const o = Math.round(at * SR);
    for (let i = Math.max(0, -o); i < s.length && o + i < this.n; i++) {
      this.L[o + i] += s[i] * gl;
      this.R[o + i] += s[i] * gr;
    }
  }
}

/** Ping-pong echo at a dotted eighth, darker on every repeat. */
function pingPong(send: Float32Array, spb: number, fb = 0.42): [Float32Array, Float32Array] {
  const d = Math.max(1, Math.round(0.75 * spb * SR));
  const L = new Float32Array(send.length);
  const R = new Float32Array(send.length);
  let lpL = 0, lpR = 0;
  for (let i = 0; i < send.length; i++) {
    const fromR = i >= d ? R[i - d] : 0;
    const fromL = i >= d ? L[i - d] : 0;
    lpL += 0.45 * (send[i] + fromR * fb - lpL);
    lpR += 0.45 * (fromL - lpR);
    L[i] = lpL;
    R[i] = lpR;
  }
  // the first repeat is on the left, the next on the right: the dry signal is not in these buffers
  const outL = new Float32Array(send.length);
  const outR = new Float32Array(send.length);
  for (let i = d; i < send.length; i++) {
    outL[i] = L[i - d];
    outR[i] = R[i - d];
  }
  return [outL, outR];
}

/** Mix a soundtrack of `duration` seconds. Returns interleaved stereo float samples at 48 kHz. */
export function mix(spec: SoundSpec, duration: number, cwd = '.'): Float32Array {
  const n = Math.max(1, Math.round(duration * SR));
  const g = grid(spec.tempo ?? 120);
  const key = parseKey(spec.key);
  const make = (h: Hit, seed: number) => {
    const pitched = PITCHED.has(h.play);
    const oct = (OCTAVE[h.play] ?? 4) + (h.octave ?? 0);
    const f = pitched ? key.freq(h.note ?? 1, oct) : undefined;
    const o: VoiceOptions = { f, vel: h.vel ?? 0.7, len: h.len, spb: g.spb, seed };
    if (h.play === 'stab' && f) {
      o.third = key.freq((h.note ?? 1) + 2, oct) / f;
      o.fifth = key.freq((h.note ?? 1) + 4, oct) / f;
    }
    return voice(h.play, o);
  };

  // the groove, with the kick pushing everything else in it down for a moment
  const groove = new Bus(n);
  const ghits = grooveHits(spec, duration);
  ghits.forEach((h, i) => groove.put(make(h, 1000 + i), h.at, 1, h.play === 'hat' || h.play === 'open' ? (i % 2 ? 0.25 : -0.25) : 0));
  const kicks = ghits.filter(h => h.play === 'kick').map(h => Math.round(h.at * SR));
  if (kicks.length) {
    const pump = new Float32Array(n).fill(1);
    for (const k of kicks) for (let i = 0; i < 0.18 * SR && k + i < n; i++) if (k + i >= 0) pump[k + i] = Math.min(pump[k + i], 1 - 0.35 * Math.exp((-i / SR) * 14));
    // the kick itself must not duck: put kicks back after
    const kickBus = new Bus(n);
    ghits.forEach((h, i) => { if (h.play === 'kick') kickBus.put(make(h, 1000 + i), h.at, 1); });
    for (let i = 0; i < n; i++) {
      groove.L[i] = (groove.L[i] - kickBus.L[i]) * pump[i] + kickBus.L[i];
      groove.R[i] = (groove.R[i] - kickBus.R[i]) * pump[i] + kickBus.R[i];
    }
  }

  // the hits, and a send of the pitched and clap ones to the echo
  const hits = new Bus(n);
  const send = new Float32Array(n);
  (spec.hits ?? []).forEach((h, i) => {
    const at = hitTime(h, g); // a riser starts here and lands len beats later
    const s = make(h, i + 1);
    hits.put(s, at, 1, h.pan ?? 0);
    if ((PITCHED.has(h.play) && h.play !== 'bass') || h.play === 'clap') {
      const o = Math.round(at * SR);
      for (let k = Math.max(0, -o); k < s.length && o + k < n; k++) send[o + k] += s[k];
    }
  });
  const wet = spec.echo ?? 0.25;
  if (wet > 0) {
    const [eL, eR] = pingPong(send, g.spb);
    for (let i = 0; i < n; i++) {
      hits.L[i] += eL[i] * wet;
      hits.R[i] += eR[i] * wet;
    }
  }

  // voice, and how loud it is over time, for stepping the groove and music back
  const out = new Bus(n);
  const env = new Float32Array(n);
  for (const v of spec.voice ?? []) {
    const [l, r] = decode(path.resolve(cwd, v.file));
    const o = Math.round(v.at * SR);
    for (let i = 0; i < l.length && o + i < n; i++) {
      if (o + i < 0) continue;
      out.L[o + i] += l[i] * (v.gain ?? 1);
      out.R[o + i] += r[i] * (v.gain ?? 1);
      env[o + i] = Math.max(env[o + i], Math.abs(l[i]) + Math.abs(r[i]));
    }
  }
  const under = new Float32Array(n);
  {
    const att = Math.exp(-1 / (0.015 * SR));
    const rel = Math.exp(-1 / (0.4 * SR));
    let fl = 0;
    for (let i = 0; i < n; i++) {
      const x = Math.min(1, env[i] * 6);
      fl = x > fl ? x + (fl - x) * att : x + (fl - x) * rel;
      under[i] = fl;
    }
  }

  const music = spec.music ? decode(path.resolve(cwd, spec.music.file), spec.music.from ?? 0) : null;
  const mg = spec.music?.gain ?? 0.25;
  const md = spec.music?.duck ?? 0.6;
  const tail = Math.round(0.6 * SR);
  for (let i = 0; i < n; i++) {
    const back = 1 - 0.55 * under[i];
    out.L[i] += groove.L[i] * back + hits.L[i] * (1 - 0.35 * under[i]);
    out.R[i] += groove.R[i] * back + hits.R[i] * (1 - 0.35 * under[i]);
    if (music && i < music[0].length) {
      const k = mg * (1 - md * under[i]) * Math.min(1, i / (0.05 * SR), (n - i) / tail);
      out.L[i] += music[0][i] * k;
      out.R[i] += music[1][i] * k;
    }
  }

  // master: bring the peak to just under full scale, a gentle knee for whatever still pokes over
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out.L[i]), Math.abs(out.R[i]));
  const norm = peak > 0.79 ? 0.79 / peak : 1;
  const knee = (x: number) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.15 * Math.tanh((Math.abs(x) - 0.7) / 0.15)));
  const pcm = new Float32Array(n * 2);
  const fade = Math.min(n, Math.round(0.01 * SR));
  for (let i = 0; i < n; i++) {
    const e = Math.min(1, (n - 1 - i) / fade);
    pcm[2 * i] = knee(out.L[i] * norm) * e;
    pcm[2 * i + 1] = knee(out.R[i] * norm) * e;
  }
  return pcm;
}

/** Write the soundtrack as a 16-bit stereo WAV. */
export function writeSoundtrack(spec: SoundSpec, duration: number, file: string, cwd = '.'): string {
  const pcm = mix(spec, duration, cwd);
  const data = Buffer.alloc(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(SR, 24);
  head.writeUInt32LE(SR * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  const out = path.resolve(file);
  fs.writeFileSync(out, Buffer.concat([head, data]));
  return out;
}

export const hasSound = (s?: SoundSpec): s is SoundSpec => !!s && !!(s.hits?.length || s.groove || s.voice?.length || s.music);

// ---------------------------------------------------------------------------------------------------- voice-over

export interface VoiceLine extends VoiceClip {
  index: number;
  duration: number;
  end: number;
}

export interface VoiceTrack {
  clips: VoiceLine[];
  /** when the last line ends */
  end: number;
}

/** Seconds of audio in a file. */
export function audioDuration(file: string): number {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const d = parseFloat(r.stdout?.toString() ?? '');
  if (r.status !== 0 || !(d > 0)) throw new Error(`could not read the length of ${file}`);
  return d;
}

/**
 * Lay voice-over lines out: one audio file per line. Without a grid each starts `gap` seconds after the last one ends.
 * With `grid`, each line starts on the next beat (or 1/div of a beat) after that, so the voice sits on the music.
 */
export function voiceTrack(files: readonly string[], o: { start?: number; gap?: number; gain?: number; grid?: Grid; div?: number } = {}): VoiceTrack {
  let at = o.start ?? 0.3;
  const clips = files.map((file, index) => {
    const duration = audioDuration(file);
    if (o.grid) at = Math.max(at, o.grid.beat(Math.ceil(o.grid.at(at) * (o.div ?? 1) - 1e-6) / (o.div ?? 1)));
    const c: VoiceLine = { index, file, at, duration, end: at + duration, gain: o.gain };
    at = c.end + (o.gap ?? 0.25);
    return c;
  });
  return { clips, end: clips.length ? clips[clips.length - 1].end : 0 };
}

/**
 * Subtitles from voice lines: each line's words are shown a few at a time, spread over the time that line is spoken.
 * `texts[i]` is what `track.clips[i]` says.
 */
export function captionsFor(track: VoiceTrack, texts: readonly string[], maxWords = 4): { from: number; to: number; text: string }[] {
  const out: { from: number; to: number; text: string }[] = [];
  track.clips.forEach((c, i) => {
    const words = (texts[i] ?? '').split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const groups: string[][] = [];
    for (let k = 0; k < words.length; k += maxWords) groups.push(words.slice(k, k + maxWords));
    // a short tail would flash by: fold it into the group before
    if (groups.length > 1 && groups[groups.length - 1].length === 1) groups[groups.length - 2].push(...groups.pop()!);
    const chars = groups.map(g => g.join(' ').length);
    const total = chars.reduce((a, b) => a + b, 0);
    let t = c.at;
    groups.forEach((g, k) => {
      const d = (c.duration * chars[k]) / total;
      out.push({ from: t, to: k === groups.length - 1 ? c.end + 0.12 : t + d, text: g.join(' ') });
      t += d;
    });
  });
  return out;
}
