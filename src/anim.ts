// Time helpers. Nothing here keeps state: each value is computed from the time you pass in, so any frame can be rendered on its own, in any order, on any worker.

export const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

/** 0 before `start`, 1 after `end`, linear in between. */
export const progress = (t: number, start: number, end: number): number =>
  end <= start ? (t >= end ? 1 : 0) : clamp((t - start) / (end - start));

export type Ease = (u: number) => number;

const outBack = (s = 1.70158): Ease => u => 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2;

export const ease = {
  linear: (u: number) => u,
  inQuad: (u: number) => u * u,
  outQuad: (u: number) => 1 - (1 - u) * (1 - u),
  inOutQuad: (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2),
  inCubic: (u: number) => u ** 3,
  outCubic: (u: number) => 1 - (1 - u) ** 3,
  inOutCubic: (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2),
  outExpo: (u: number) => (u >= 1 ? 1 : 1 - 2 ** (-10 * u)),
  inOutExpo: (u: number) =>
    u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 2 ** (20 * u - 10) / 2 : (2 - 2 ** (-20 * u + 10)) / 2,
  outBack: outBack(),
  outBackWith: outBack,
} as const;

export interface SpringOptions {
  stiffness?: number;
  damping?: number;
  mass?: number;
  /** initial velocity, in units of the travel per second */
  velocity?: number;
}

/**
 * A damped spring released at t = 0, travelling from 0 towards 1. Closed form, so it costs the same at any t
 * and never drifts. Returns 0 for t <= 0. Overshoots above 1 when underdamped.
 */
export function spring(t: number, { stiffness = 170, damping = 26, mass = 1, velocity = 0 }: SpringOptions = {}): number {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const x0 = -1; // displacement from the target at release
  const v0 = velocity;
  let x: number;
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    x = Math.exp(-zeta * w0 * t) * (x0 * Math.cos(wd * t) + ((v0 + zeta * w0 * x0) / wd) * Math.sin(wd * t));
  } else if (zeta === 1) {
    x = Math.exp(-w0 * t) * (x0 + (v0 + w0 * x0) * t);
  } else {
    const s = Math.sqrt(zeta * zeta - 1);
    const r1 = -w0 * (zeta - s);
    const r2 = -w0 * (zeta + s);
    const c2 = (v0 - r1 * x0) / (r2 - r1);
    const c1 = x0 - c2;
    x = c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t);
  }
  return 1 + x;
}

/** A spring that starts at `start` seconds. */
export const springAt = (t: number, start: number, opts?: SpringOptions): number => spring(t - start, opts);

export type Key = [time: number, value: number, ease?: Ease];

/**
 * Piecewise keyframes: `keys([[0, 0], [1, 100, ease.outCubic], [2, 40]], t)`.
 * The ease on a key shapes the segment that arrives at it. Holds the first and last values outside the range.
 */
export function keys(list: Key[], t: number): number {
  if (list.length === 0) return 0;
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    const [t1, v1, e = ease.inOutCubic] = list[i];
    if (t <= t1) {
      const [t0, v0] = list[i - 1];
      return lerp(v0, v1, e(progress(t, t0, t1)));
    }
  }
  return list[list.length - 1][1];
}

/** Deterministic pseudo-random in [0, 1) from any number of integer or float seeds. */
export function hash(...seeds: number[]): number {
  let h = 2166136261 >>> 0;
  for (const s of seeds) {
    const v = Math.floor(s * 1000003) | 0;
    h = Math.imul(h ^ (v & 0xff), 16777619);
    h = Math.imul(h ^ ((v >>> 8) & 0xff), 16777619);
    h = Math.imul(h ^ ((v >>> 16) & 0xff), 16777619);
    h = Math.imul(h ^ (v >>> 24), 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
