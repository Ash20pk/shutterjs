// The virtual shutter. A frame at time t is the average of the scene over the time the shutter is open, centred on t.
// The average is taken in linear light (what a sensor sums), not on sRGB bytes, so a fast bright edge smears into a
// bright streak instead of a muddy grey one.

/** Shutter angle in degrees to open time in seconds: 180 deg at 30 fps is open for 1/60 s. */
export const openTime = (angle: number, fps: number): number => Math.max(0, angle) / 360 / fps;

/** The span of the scene the shutter may see for a frame at t: [lo, hi), bounded by the clip and the cuts around t. */
export function shotBounds(t: number, cuts: readonly number[], duration: number): [number, number] {
  let lo = 0;
  let hi = duration;
  for (const c of cuts) {
    if (c <= t) lo = Math.max(lo, c);
    else hi = Math.min(hi, c);
  }
  return [lo, hi];
}

const EPS = 1e-6;

/**
 * Sample instants for one frame. The open window [t - open/2, t + open/2] is clipped to the shot, and the n samples
 * are spread evenly over what is left, so a frame next to a cut still gets n distinct instants from its own side.
 */
export function sampleTimes(t: number, open: number, n: number, cuts: readonly number[], duration: number): number[] {
  const [lo, hi] = shotBounds(t, cuts, duration);
  const a = Math.max(lo, t - open / 2);
  const b = Math.min(hi - EPS, t + open / 2);
  if (n <= 1 || b <= a) return [Math.min(Math.max(t, lo), hi - EPS)];
  const out = new Array<number>(n);
  for (let k = 0; k < n; k++) out[k] = a + ((b - a) * (k + 0.5)) / n;
  return out;
}

/** How many samples a frame needs so that consecutive samples are at most `gap` pixels apart. */
export function samplesFor(travelPx: number, gap: number, min: number, max: number): number {
  if (!(travelPx > 0)) return min;
  return Math.max(min, Math.min(max, Math.ceil(travelPx / gap) + 1));
}

// sRGB byte -> linear light as a 16-bit integer, and back. Integer sums stay exact.
const LIN = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const u = i / 255;
  LIN[i] = Math.round((u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4) * 65535);
}
const SRGB = new Uint8Array(65536);
for (let i = 0; i < 65536; i++) {
  const l = i / 65535;
  const s = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
  SRGB[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

export const srgbToLinear16 = (v: number): number => LIN[v];
export const linear16ToSrgb = (v: number): number => SRGB[v];

/** Sums RGBA captures in linear light and resolves to one RGB24 frame. Reused across frames to avoid allocation. */
export class Accumulator {
  private sum: Uint32Array;
  private count = 0;

  constructor(readonly pixels: number) {
    this.sum = new Uint32Array(pixels * 3);
  }

  reset(): void {
    this.sum.fill(0);
    this.count = 0;
  }

  get samples(): number {
    return this.count;
  }

  add(rgba: Uint8Array | Uint8ClampedArray): void {
    const s = this.sum;
    const n = this.pixels;
    for (let p = 0, i = 0, j = 0; p < n; p++, i += 4, j += 3) {
      s[j] += LIN[rgba[i]];
      s[j + 1] += LIN[rgba[i + 1]];
      s[j + 2] += LIN[rgba[i + 2]];
    }
    this.count++;
  }

  /** The average as RGB24. */
  resolve(out: Buffer = Buffer.allocUnsafe(this.pixels * 3)): Buffer {
    const s = this.sum;
    const c = this.count || 1;
    const half = c >>> 1;
    for (let i = 0; i < s.length; i++) out[i] = SRGB[((s[i] + half) / c) | 0];
    return out;
  }
}

/** Drop the alpha channel: RGBA -> RGB24. */
export function rgbaToRgb(rgba: Uint8Array | Uint8ClampedArray, pixels: number, out: Buffer = Buffer.allocUnsafe(pixels * 3)): Buffer {
  for (let p = 0, i = 0, j = 0; p < pixels; p++, i += 4, j += 3) {
    out[j] = rgba[i];
    out[j + 1] = rgba[i + 1];
    out[j + 2] = rgba[i + 2];
  }
  return out;
}

export function sameBytes(a: Uint8Array | Uint8ClampedArray, b: Uint8Array | Uint8ClampedArray): boolean {
  return Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
}
