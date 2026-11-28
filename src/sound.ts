// Sound: effects synthesised from scratch, voice and music files mixed in, one room shared by all the effects so they
// sound like the same place. Deterministic: the same spec always gives the same samples.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SR = 48000;

export type Sfx = 'pop' | 'tick' | 'click' | 'key' | 'whoosh' | 'thud' | 'rise' | 'chime' | 'blip' | 'swell';

export const SFX_NAMES: readonly Sfx[] = ['pop', 'tick', 'click', 'key', 'whoosh', 'thud', 'rise', 'chime', 'blip', 'swell'];

export interface SoundEvent {
  /** seconds */
  at: number;
  sound: Sfx;
  /** 0 to 1; default 0.6 */
  gain?: number;
  /** -1 left to 1 right; default 0 */
  pan?: number;
  /** length in seconds for whoosh, rise and swell */
  dur?: number;
  /** pitch multiplier; 2 is an octave up */
  pitch?: number;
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
  events?: SoundEvent[];
  voice?: VoiceClip[];
  music?: MusicBed;
  /** how much room the effects get, 0 to 1; default 0.14 */
  room?: number;
}

// a small deterministic noise source
function noise(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return (s / 4294967296) * 2 - 1;
  };
}

const TAU = Math.PI * 2;

/** One effect as mono samples. */
export function synth(e: SoundEvent, seed = 1): Float32Array {
  const p = e.pitch ?? 1;
  const rnd = noise(seed + 17);
  const make = (seconds: number, f: (t: number, u: number, i: number) => number): Float32Array => {
    const n = Math.max(1, Math.round(seconds * SR));
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = f(i / SR, i / n, i);
    // a few milliseconds of fade at both ends so nothing clicks
    const edge = Math.min(n >> 1, 96);
    for (let i = 0; i < edge; i++) {
      out[i] *= i / edge;
      out[n - 1 - i] *= i / edge;
    }
    return out;
  };
  // sine with a frequency that glides: integrate the phase
  const glide = (seconds: number, f0: number, f1: number, env: (u: number) => number, curve = 1): Float32Array => {
    let ph = 0;
    return make(seconds, (_t, u) => {
      ph += (TAU * (f0 + (f1 - f0) * u ** curve) * p) / SR;
      return Math.sin(ph) * env(u);
    });
  };
  // noise through a state-variable band-pass whose centre moves
  const swept = (seconds: number, f0: number, f1: number, q: number, env: (u: number) => number): Float32Array => {
    let low = 0;
    let band = 0;
    return make(seconds, (_t, u) => {
      const f = 2 * Math.sin((Math.PI * Math.min(0.24 * SR, (f0 + (f1 - f0) * u) * p)) / SR);
      low += f * band;
      const high = rnd() - low - q * band;
      band += f * high;
      return band * env(u);
    });
  };
  switch (e.sound) {
    case 'pop':
      return glide(0.11, 620, 190, u => Math.exp(-u * 5) * 0.9, 0.5);
    case 'blip':
      return glide(0.07, 880, 880, u => Math.exp(-u * 3.5) * 0.6);
    case 'thud': {
      const body = glide(0.26, 110, 42, u => Math.exp(-u * 4.5), 0.6);
      const hit = swept(0.03, 900, 300, 0.9, u => (1 - u) * 0.5);
      for (let i = 0; i < hit.length; i++) body[i] += hit[i];
      return body;
    }
    case 'tick':
      return swept(0.022, 5200, 4200, 0.5, u => Math.exp(-u * 6) * 0.9);
    case 'key':
      return swept(0.03, 2600 + rnd() * 700, 1900, 0.7, u => Math.exp(-u * 7) * 0.8);
    case 'click': {
      const down = swept(0.014, 3400, 2400, 0.6, u => Math.exp(-u * 5));
      const out = new Float32Array(Math.round(0.07 * SR));
      out.set(down, 0);
      const up = swept(0.012, 4200, 3000, 0.6, u => Math.exp(-u * 5) * 0.55);
      out.set(up, Math.round(0.05 * SR));
      return out;
    }
    case 'whoosh':
      return swept(e.dur ?? 0.38, 500, 3200, 0.55, u => Math.sin(Math.PI * u) ** 1.6 * 0.9);
    case 'swell':
      return swept(e.dur ?? 0.9, 300, 1800, 0.35, u => u ** 2.2 * (u > 0.94 ? (1 - u) / 0.06 : 1));
    case 'rise': {
      const a = glide(e.dur ?? 0.55, 260, 780, u => Math.sin(Math.PI * u ** 0.8) * 0.45, 1.6);
      const b = glide(e.dur ?? 0.55, 390, 1170, u => Math.sin(Math.PI * u ** 0.8) * 0.22, 1.6);
      for (let i = 0; i < a.length; i++) a[i] += b[i];
      return a;
    }
    case 'chime': {
      const partials: [number, number, number][] = [[880, 0.5, 3.2], [1320, 0.28, 4.2], [2640, 0.1, 6.5], [1760, 0.12, 5]];
      return make(1.1, (t, u) => {
        let v = 0;
        for (const [f, g, d] of partials) v += Math.sin(TAU * f * p * t) * g * Math.exp(-u * d);
        return v;
      });
    }
  }
}

// One shared room: four combs into two all-passes (a plain Schroeder reverb), short and dark.
function room(dry: Float32Array): Float32Array {
  const out = new Float32Array(dry.length);
  for (const [ms, fb] of [[29.7, 0.74], [37.1, 0.72], [41.1, 0.7], [43.7, 0.69]] as const) {
    const d = Math.round((ms / 1000) * SR);
    const buf = new Float32Array(d);
    let lp = 0;
    for (let i = 0, k = 0; i < dry.length; i++, k = (k + 1) % d) {
      const y = buf[k];
      lp = y * 0.6 + lp * 0.4; // damp the highs on each pass
      buf[k] = dry[i] + lp * fb;
      out[i] += y * 0.25;
    }
  }
  for (const ms of [5, 1.7]) {
    const d = Math.round((ms / 1000) * SR);
    const buf = new Float32Array(d);
    for (let i = 0, k = 0; i < out.length; i++, k = (k + 1) % d) {
      const b = buf[k];
      const x = out[i];
      buf[k] = x + b * 0.5;
      out[i] = b - x * 0.5;
    }
  }
  return out;
}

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

/** Mix a soundtrack of `duration` seconds. Returns interleaved stereo float samples at 48 kHz. */
export function mix(spec: SoundSpec, duration: number, cwd = '.'): Float32Array {
  const n = Math.max(1, Math.round(duration * SR));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const add = (l: Float32Array, r: Float32Array, at: number, gl: number, gr: number) => {
    const o = Math.round(at * SR);
    for (let i = Math.max(0, -o); i < l.length && o + i < n; i++) {
      L[o + i] += l[i] * gl;
      R[o + i] += r[i] * gr;
    }
  };

  // effects: dry into the mix, a mono send into the room
  const send = new Float32Array(n);
  (spec.events ?? []).forEach((e, i) => {
    const s = synth(e, i + 1);
    const g = e.gain ?? 0.6;
    const pan = Math.max(-1, Math.min(1, e.pan ?? 0));
    add(s, s, e.at, g * Math.cos(((pan + 1) * Math.PI) / 4) * 1.414, g * Math.sin(((pan + 1) * Math.PI) / 4) * 1.414);
    const o = Math.round(e.at * SR);
    for (let k = Math.max(0, -o); k < s.length && o + k < n; k++) send[o + k] += s[k] * g;
  });
  const wet = spec.room ?? 0.14;
  if (wet > 0 && spec.events?.length) {
    const rv = room(send);
    for (let i = 0; i < n; i++) {
      L[i] += rv[i] * wet;
      R[i] += rv[Math.max(0, i - 211)] * wet; // a few ms apart, so the room has width
    }
  }

  // voice, and its loudness over time for ducking the music
  const env = new Float32Array(n);
  for (const v of spec.voice ?? []) {
    const [l, r] = decode(path.resolve(cwd, v.file));
    add(l, r, v.at, v.gain ?? 1, v.gain ?? 1);
    const o = Math.round(v.at * SR);
    for (let i = 0; i < l.length && o + i < n; i++) if (o + i >= 0) env[o + i] = Math.max(env[o + i], Math.abs(l[i]) + Math.abs(r[i]));
  }

  if (spec.music) {
    const [l, r] = decode(path.resolve(cwd, spec.music.file), spec.music.from ?? 0);
    const g = spec.music.gain ?? 0.25;
    const duck = spec.music.duck ?? 0.6;
    const up = Math.exp(-1 / (0.02 * SR));
    const down = Math.exp(-1 / (0.35 * SR));
    const fade = Math.round(0.6 * SR);
    let follow = 0;
    for (let i = 0; i < n && i < l.length; i++) {
      const x = Math.min(1, env[i] * 6);
      follow = x > follow ? x + (follow - x) * up : x + (follow - x) * down;
      const k = g * (1 - duck * follow) * Math.min(1, i / (0.05 * SR), (n - i) / fade);
      L[i] += l[i] * k;
      R[i] += r[i] * k;
    }
  }

  // bring the peak under full scale, then round off anything a transient still pushes over
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const norm = peak > 0.89 ? 0.89 / peak : 1;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    out[2 * i] = Math.tanh(L[i] * norm * 1.05) / 1.05;
    out[2 * i + 1] = Math.tanh(R[i] * norm * 1.05) / 1.05;
  }
  return out;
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

export const hasSound = (s?: SoundSpec): s is SoundSpec => !!s && !!(s.events?.length || s.voice?.length || s.music);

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
 * Lay voice-over lines end to end: one audio file per line, each starting `gap` seconds after the last one ends.
 * Use the times it returns to place the pictures, so the cut follows the voice instead of guessing at it.
 */
export function voiceTrack(files: readonly string[], o: { start?: number; gap?: number; gain?: number } = {}): VoiceTrack {
  let at = o.start ?? 0.3;
  const clips = files.map((file, index) => {
    const duration = audioDuration(file);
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
