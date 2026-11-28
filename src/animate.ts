// Animation building blocks: in and out animations, text that arrives word by word, shared-element morphs, a pointer
// that drives the interface, hand-drawn marks, camera paths and shot-to-shot transitions.
// All stateless: each takes the time and returns what to draw.
import type { CanvasRenderingContext2D } from 'skia-canvas';
import { clamp, ease, lerp, progress, spring, type Ease, type SpringOptions } from './anim.js';
import type { CameraState } from './camera.js';
import type { FrameInfo } from './scene.js';

// ---------------------------------------------------------------------------------------------------- poses

/** Where something is relative to its resting place: offset in scene units, scale, rotation, opacity. */
export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  alpha: number;
}

export const REST: Pose = Object.freeze({ x: 0, y: 0, scale: 1, rotate: 0, alpha: 1 });

/** A move gives the pose at scene time t. */
export type Anim = (t: number) => Pose;

export interface AnimOptions {
  /** when it starts, seconds */
  at?: number;
  /** how far it travels, scene units */
  distance?: number;
  /** entrances are springs; give stiffness / damping to change the feel */
  spring?: SpringOptions;
  /** exits are eased over `dur` */
  dur?: number;
  ease?: Ease;
}

const SNAPPY: SpringOptions = { stiffness: 220, damping: 20 };
const BOUNCY: SpringOptions = { stiffness: 260, damping: 15 };

function entrance(make: (s: number, o: Required<Pick<AnimOptions, 'distance'>>) => Partial<Pose>, d: number, feel: SpringOptions) {
  return (o: AnimOptions = {}): Anim => {
    const at = o.at ?? 0;
    const distance = o.distance ?? d;
    const sp = o.spring ?? feel;
    return t => {
      if (t <= at) return { ...REST, ...make(0, { distance }), alpha: 0 };
      const s = spring(t - at, sp);
      return { ...REST, ...make(s, { distance }), alpha: clamp((t - at) / 0.16) };
    };
  };
}

/** Entrances. Each returns a Anim: `const m = enter.rise({ at: 1.2 })`, then `pose(ctx, m(t), x, y, draw)`. */
export const enter = {
  /** comes up from below */
  rise: entrance((s, o) => ({ y: (1 - s) * o.distance }), 90, SNAPPY),
  /** comes down from above */
  drop: entrance((s, o) => ({ y: -(1 - s) * o.distance }), 90, SNAPPY),
  /** slides in from the left */
  left: entrance((s, o) => ({ x: -(1 - s) * o.distance }), 160, SNAPPY),
  /** slides in from the right */
  right: entrance((s, o) => ({ x: (1 - s) * o.distance }), 160, SNAPPY),
  /** scales up from small with a little overshoot */
  pop: entrance(s => ({ scale: 0.6 + 0.4 * s }), 0, BOUNCY),
  /** scales down from large: lands on the frame */
  land: entrance(s => ({ scale: 1.5 - 0.5 * s }), 0, SNAPPY),
  /** swings in with a tilt */
  swing: entrance((s, o) => ({ rotate: (1 - s) * -0.18, y: (1 - s) * o.distance }), 60, BOUNCY),
  /** opacity only */
  fade: (o: AnimOptions = {}): Anim => {
    const at = o.at ?? 0;
    const dur = o.dur ?? 0.3;
    return t => ({ ...REST, alpha: progress(t, at, at + dur) });
  },
} as const;

function leaving(make: (u: number, distance: number) => Partial<Pose>, d: number) {
  return (o: AnimOptions = {}): Anim => {
    const at = o.at ?? 0;
    const dur = o.dur ?? 0.28;
    const e = o.ease ?? ease.inCubic;
    const distance = o.distance ?? d;
    return t => {
      const u = e(progress(t, at, at + dur));
      return { ...REST, ...make(u, distance), alpha: 1 - u };
    };
  };
}

/** Exits. Combine with an entrance using `both`. */
export const exit = {
  fade: leaving(() => ({}), 0),
  /** drops away downward */
  sink: leaving((u, d) => ({ y: u * d }), 70),
  /** lifts away upward */
  lift: leaving((u, d) => ({ y: -u * d }), 70),
  left: leaving((u, d) => ({ x: -u * d }), 160),
  right: leaving((u, d) => ({ x: u * d }), 160),
  shrink: leaving(u => ({ scale: 1 - 0.3 * u }), 0),
} as const;

/** Run several animations together: offsets and rotations add, scales and opacities multiply. */
export function combine(...anims: Anim[]): Anim {
  return t => {
    const p = { ...REST };
    for (const m of anims) {
      const q = m(t);
      p.x += q.x;
      p.y += q.y;
      p.rotate += q.rotate;
      p.scale *= q.scale;
      p.alpha *= q.alpha;
    }
    return p;
  };
}

/** Draw something in a pose. (ox, oy) is the point it scales and turns around: usually its centre. */
export function pose(ctx: CanvasRenderingContext2D, p: Pose, ox: number, oy: number, draw: () => void): void {
  if (p.alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= clamp(p.alpha);
  ctx.translate(ox + p.x, oy + p.y);
  if (p.rotate) ctx.rotate(p.rotate);
  if (p.scale !== 1) ctx.scale(p.scale, p.scale);
  ctx.translate(-ox, -oy);
  draw();
  ctx.restore();
}

/** A 0 → 1 → 0 pulse starting at `at`: the squash of a button under a press, the kick of a number that changed. */
export function pulse(t: number, at: number, dur = 0.24): number {
  const u = progress(t, at, at + dur);
  return u <= 0 || u >= 1 ? 0 : Math.sin(u * Math.PI);
}

/** The time of the frame being drawn, not of the blur sample. Use it for anything that changes in steps. */
export const frameTime = (info: FrameInfo): number => info.frame / info.fps;

// ---------------------------------------------------------------------------------------------------- type

/** Break text into lines no wider than maxWidth, using the context's current font. */
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > maxWidth) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

/** The largest font size up to `size` at which the text fits in maxWidth. `font` is a template: 'bold {}px Inter'. */
export function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, font = 'bold {}px sans-serif'): number {
  ctx.save();
  ctx.font = font.replace('{}', String(size));
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w <= maxWidth ? size : Math.floor((size * maxWidth) / w);
}

export interface RevealOptions {
  /** when the first piece arrives */
  at?: number;
  /** seconds between pieces */
  gap?: number;
  /** what arrives one at a time */
  by?: 'word' | 'char' | 'line';
  maxWidth?: number;
  /** line height as a multiple of the font size */
  leading?: number;
  align?: 'left' | 'center' | 'right';
  /** the entrance each piece makes; default a short rise */
  move?: (at: number, index: number) => Anim;
  /** words to draw in another colour: { fast: '#ffb347' } */
  accent?: Record<string, string>;
  /** when everything leaves together (optional) */
  out?: number;
}

export interface RevealLayout {
  width: number;
  height: number;
  lines: number;
  /** when the last piece has arrived and settled */
  end: number;
}

/**
 * Text that arrives a word (or letter, or line) at a time. Set ctx.font and ctx.fillStyle first.
 * (x, y) is the left / centre / right of the first baseline, depending on `align`.
 */
export function reveal(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, t: number, o: RevealOptions = {}): RevealLayout {
  const at = o.at ?? 0;
  const by = o.by ?? 'word';
  const gap = o.gap ?? (by === 'char' ? 0.025 : by === 'line' ? 0.16 : 0.07);
  const align = o.align ?? 'center';
  const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? '40');
  const lh = size * (o.leading ?? 1.18);
  const lines = wrapLines(ctx, text, o.maxWidth ?? Infinity);
  const mk = o.move ?? (a => enter.rise({ at: a, distance: size * 0.6 }));
  const base = ctx.fillStyle;
  const space = ctx.measureText(' ').width;
  let index = 0;
  let width = 0;
  ctx.save();
  ctx.textAlign = 'left';
  if (o.out !== undefined) ctx.globalAlpha *= 1 - progress(t, o.out, o.out + 0.22);
  lines.forEach((line, li) => {
    const lw = ctx.measureText(line).width;
    width = Math.max(width, lw);
    const x0 = align === 'center' ? x - lw / 2 : align === 'right' ? x - lw : x;
    const by0 = y + li * lh;
    const pieces: { s: string; x: number; w: number }[] = [];
    if (by === 'line') {
      pieces.push({ s: line, x: x0, w: lw });
    } else {
      let cx = x0;
      for (const word of line.split(' ')) {
        const ww = ctx.measureText(word).width;
        if (by === 'word') {
          pieces.push({ s: word, x: cx, w: ww });
        } else {
          let lx = cx;
          for (const ch of word) {
            const cw = ctx.measureText(ch).width;
            pieces.push({ s: ch, x: lx, w: cw });
            lx += cw;
          }
        }
        cx += ww + space;
      }
    }
    for (const p of pieces) {
      const m = mk(at + index * gap, index);
      const key = p.s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
      const colour = o.accent && Object.entries(o.accent).find(([k]) => k.toLowerCase() === key)?.[1];
      pose(ctx, m(t), p.x + p.w / 2, by0 - size * 0.35, () => {
        ctx.fillStyle = colour ?? base;
        ctx.fillText(p.s, p.x, by0);
      });
      index++;
    }
  });
  ctx.restore();
  return { width, height: lines.length * lh, lines: lines.length, end: at + Math.max(0, index - 1) * gap + 0.45 };
}

/** The part of a string typed so far, at `cps` characters a second. Pass the frame's time (see frameTime). */
export function typed(text: string, t: number, at = 0, cps = 28): string {
  return text.slice(0, Math.max(0, Math.min(text.length, Math.floor((t - at) * cps))));
}

/** A number counting from one value to another. Pass the frame's time so blur never mixes two digits. */
export function counter(t: number, at: number, dur: number, from: number, to: number, e: Ease = ease.outCubic): number {
  return lerp(from, to, e(progress(t, at, at + dur)));
}

export interface Caption {
  from: number;
  to: number;
  text: string;
}

export interface CaptionStyle {
  /** centre x and baseline y of the first line */
  x: number;
  y: number;
  maxWidth?: number;
  /** 'bold {}px sans-serif' */
  font?: string;
  size?: number;
  color?: string;
  /** colour of the word being spoken; leave out for plain captions */
  active?: string;
  /** a rounded box behind the text; leave out for none */
  box?: string;
}

/** Subtitles: the caption whose time contains t, popped in, with the spoken word lit if `active` is set. */
export function captions(ctx: CanvasRenderingContext2D, t: number, list: readonly Caption[], s: CaptionStyle): void {
  const c = list.find(c => t >= c.from && t < c.to);
  if (!c) return;
  const size = s.size ?? 54;
  ctx.save();
  ctx.font = (s.font ?? 'bold {}px sans-serif').replace('{}', String(size));
  const lines = wrapLines(ctx, c.text, s.maxWidth ?? 860);
  const lh = size * 1.22;
  const k = spring(t - c.from, { stiffness: 320, damping: 24 });
  const words = c.text.split(/\s+/).filter(Boolean);
  const spoken = Math.min(words.length - 1, Math.floor(progress(t, c.from, c.to) * words.length));
  ctx.translate(s.x, s.y);
  ctx.scale(0.94 + 0.06 * k, 0.94 + 0.06 * k);
  ctx.globalAlpha *= clamp((t - c.from) / 0.08);
  if (s.box) {
    const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + size * 0.9;
    ctx.fillStyle = s.box;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -size * 1.05, w, lines.length * lh + size * 0.45, size * 0.32);
    ctx.fill();
  }
  ctx.textAlign = 'left';
  let n = 0;
  const space = ctx.measureText(' ').width;
  lines.forEach((line, li) => {
    let x = -ctx.measureText(line).width / 2;
    for (const w of line.split(' ')) {
      ctx.fillStyle = s.active && n === spoken ? s.active : s.color ?? '#ffffff';
      ctx.fillText(w, x, li * lh);
      x += ctx.measureText(w).width + space;
      n++;
    }
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------- morphs

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
export const centre = (r: Rect): { x: number; y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const inset = (r: Rect, n: number): Rect => ({ x: r.x + n, y: r.y + n, w: r.w - 2 * n, h: r.h - 2 * n });
export const mixRect = (a: Rect, b: Rect, u: number): Rect =>
  ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u) });

/**
 * A shared-element morph: one box glides and resizes from a first rectangle to a second, so an element can become
 * the next thing on screen. Returns the box at time t; draw your element into it.
 */
export function morph(a: Rect, b: Rect, t: number, o: { at?: number; spring?: SpringOptions } = {}): Rect {
  const s = spring(t - (o.at ?? 0), o.spring ?? { stiffness: 150, damping: 20 });
  return mixRect(a, b, s);
}

// ---------------------------------------------------------------------------------------------------- pointer

export interface Stop {
  /** when the pointer arrives here */
  at: number;
  x: number;
  y: number;
  /** press when it arrives */
  press?: boolean;
}

export interface PointerState {
  x: number;
  y: number;
  /** 0 → 1 → 0 while pressing */
  press: number;
  alpha: number;
}

/**
 * A pointer that visits each stop at its time. It sets off early enough to arrive on time, eases along a slight arc
 * and presses on arrival. Fire the reaction at the same `at` you gave the stop, so the press and its result read as one event.
 */
export function pointer(stops: readonly Stop[], t: number, o: { fadeIn?: number; fadeOut?: number } = {}): PointerState {
  if (stops.length === 0) return { x: 0, y: 0, press: 0, alpha: 0 };
  let x = stops[0].x;
  let y = stops[0].y;
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const dur = Math.min(Math.max(0.1, b.at - a.at - 0.12), clamp(dist / 1400, 0.32, 0.8));
    const u = ease.inOutCubic(progress(t, b.at - dur, b.at));
    if (u <= 0) break;
    const lift = Math.sin(u * Math.PI) * Math.min(60, dist * 0.08);
    x = lerp(a.x, b.x, u) + (lift * (b.y - a.y)) / (dist || 1);
    y = lerp(a.y, b.y, u) - (lift * (b.x - a.x)) / (dist || 1);
  }
  let press = 0;
  for (const s of stops) if (s.press) press = Math.max(press, pulse(t, s.at - 0.04, 0.22));
  const first = stops[0].at;
  const last = stops[stops.length - 1].at;
  const alpha = Math.min(progress(t, first - (o.fadeIn ?? 0.25), first - 0.05), 1 - progress(t, last + (o.fadeOut ?? 0.5), last + (o.fadeOut ?? 0.5) + 0.25));
  return { x, y, press, alpha: stops.length === 1 ? 1 - progress(t, last + 0.5, last + 0.75) : alpha };
}

/** Draw the pointer: an arrow cursor that dips when it presses. */
export function drawPointer(ctx: CanvasRenderingContext2D, p: PointerState, o: { size?: number; fill?: string; stroke?: string } = {}): void {
  if (p.alpha <= 0.001) return;
  const s = (o.size ?? 56) / 24;
  ctx.save();
  ctx.globalAlpha *= p.alpha;
  ctx.translate(p.x, p.y);
  ctx.scale(s * (1 - 0.14 * p.press), s * (1 - 0.14 * p.press));
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 17);
  ctx.lineTo(4.6, 13.2);
  ctx.lineTo(7.6, 20);
  ctx.lineTo(10.4, 18.8);
  ctx.lineTo(7.5, 12.2);
  ctx.lineTo(13, 12.2);
  ctx.closePath();
  ctx.fillStyle = o.fill ?? '#ffffff';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = o.stroke ?? '#111318';
  ctx.stroke();
  ctx.restore();
}

/** A ring that spreads from a press. */
export function ripple(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, at: number, o: { radius?: number; color?: string; dur?: number } = {}): void {
  const u = progress(t, at, at + (o.dur ?? 0.5));
  if (u <= 0 || u >= 1) return;
  ctx.save();
  ctx.globalAlpha *= (1 - u) * 0.7;
  ctx.strokeStyle = o.color ?? '#ffffff';
  ctx.lineWidth = 4 * (1 - u) + 1;
  ctx.beginPath();
  ctx.arc(x, y, (o.radius ?? 70) * ease.outCubic(u), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------- marks

type Pt = readonly [number, number];

function pathLength(pts: readonly Pt[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return n;
}

/** Draw the first fraction u of a polyline: a line that draws itself. Set strokeStyle and lineWidth first. */
export function strokeOn(ctx: CanvasRenderingContext2D, pts: readonly Pt[], u: number): void {
  if (u <= 0 || pts.length < 2) return;
  let left = pathLength(pts) * clamp(u);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const k = d === 0 ? 1 : Math.min(1, left / d);
    ctx.lineTo(lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k));
    left -= d;
  }
  ctx.stroke();
  ctx.restore();
}

const wobble = (i: number, seed: number, amp: number): number => Math.sin(i * 1.7 + seed * 12.9) * amp + Math.sin(i * 0.6 + seed * 4.1) * amp * 0.6;

/** A hand-drawn underline under a span starting at (x, y) and w wide. u is how much of it is drawn. */
export function underline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, u: number, seed = 1): void {
  const pts: Pt[] = Array.from({ length: 13 }, (_, i) => [x + (w * i) / 12, y + wobble(i, seed, 2.2) + Math.sin((i / 12) * Math.PI) * -3] as const);
  strokeOn(ctx, pts, u);
}

/** A hand-drawn loop around a box: slightly open, slightly uneven, the way a marker circles something. */
export function circleOn(ctx: CanvasRenderingContext2D, r: Rect, u: number, seed = 1): void {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const n = 40;
  const pts: Pt[] = Array.from({ length: n + 1 }, (_, i) => {
    const a = -Math.PI * 0.62 + (i / n) * Math.PI * 2.12;
    const k = 1 + wobble(i, seed, 0.012) + (i / n) * 0.05;
    return [cx + Math.cos(a) * (r.w / 2) * 1.12 * k, cy + Math.sin(a) * (r.h / 2) * 1.25 * k] as const;
  });
  strokeOn(ctx, pts, u);
}

/** An arrow that draws itself from one point to another along a gentle curve, the head arriving last. */
export function arrowOn(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, u: number, o: { bend?: number; head?: number } = {}): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const bend = (o.bend ?? 0.18) * len;
  const mx = (from[0] + to[0]) / 2 - (dy / len) * bend;
  const my = (from[1] + to[1]) / 2 + (dx / len) * bend;
  const n = 24;
  const pts: Pt[] = Array.from({ length: n + 1 }, (_, i) => {
    const k = i / n;
    return [(1 - k) ** 2 * from[0] + 2 * k * (1 - k) * mx + k * k * to[0], (1 - k) ** 2 * from[1] + 2 * k * (1 - k) * my + k * k * to[1]] as const;
  });
  strokeOn(ctx, pts, clamp(u / 0.8));
  const hu = progress(u, 0.8, 1);
  if (hu <= 0) return;
  const a = Math.atan2(to[1] - my, to[0] - mx);
  const h = (o.head ?? 26) * hu;
  strokeOn(ctx, [[to[0] - Math.cos(a - 0.5) * h, to[1] - Math.sin(a - 0.5) * h], to, [to[0] - Math.cos(a + 0.5) * h, to[1] - Math.sin(a + 0.5) * h]], 1);
}

/** A tick that draws itself, in a box of `size` centred on (x, y). */
export function tickOn(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, u: number): void {
  const s = size / 2;
  strokeOn(ctx, [[x - s * 0.8, y + s * 0.05], [x - s * 0.2, y + s * 0.6], [x + s * 0.85, y - s * 0.6]], u);
}

/** A cross-out through a box. */
export function strikeOn(ctx: CanvasRenderingContext2D, r: Rect, u: number, seed = 1): void {
  const y = r.y + r.h / 2;
  const pts: Pt[] = Array.from({ length: 9 }, (_, i) => [r.x - 8 + ((r.w + 16) * i) / 8, y + wobble(i, seed, 2.5)] as const);
  strokeOn(ctx, pts, u);
}

/** Dim everything except one box: where to look. Call it after drawing the scene, before drawing the pointer. */
export function spotlight(ctx: CanvasRenderingContext2D, r: Rect, u: number, o: { width: number; height: number; dim?: number; radius?: number; pad?: number }): void {
  if (u <= 0) return;
  const pad = o.pad ?? 16;
  ctx.save();
  ctx.globalAlpha *= clamp(u) * (o.dim ?? 0.62);
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.rect(-o.width, -o.height, o.width * 3, o.height * 3);
  ctx.roundRect(r.x - pad, r.y - pad, r.w + 2 * pad, r.h + 2 * pad, o.radius ?? 18);
  ctx.fill('evenodd');
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------- camera

export interface CameraStop extends CameraState {
  /** when the camera arrives at this framing */
  at: number;
  /** how long the move into it takes; default 0.7 */
  dur?: number;
  ease?: Ease;
}

/** A camera that holds each framing and moves into the next one so that it arrives at its `at`. */
export function cameraPath(stops: readonly CameraStop[], t: number): Required<CameraState> {
  const full = (s: CameraState): Required<CameraState> => ({ x: s.x, y: s.y, zoom: s.zoom ?? 1, rotate: s.rotate ?? 0 });
  let cur = full(stops[0]);
  for (let i = 1; i < stops.length; i++) {
    const s = stops[i];
    const u = (s.ease ?? ease.inOutCubic)(progress(t, s.at - (s.dur ?? 0.7), s.at));
    if (u <= 0) break;
    const b = full(s);
    cur = {
      x: lerp(cur.x, b.x, u),
      y: lerp(cur.y, b.y, u),
      zoom: Math.exp(lerp(Math.log(cur.zoom), Math.log(b.zoom), u)),
      rotate: lerp(cur.rotate, b.rotate, u),
    };
  }
  return cur;
}

/** The framing that fills the frame with one box: push in on a detail. */
export function frameOn(r: Rect, width: number, height: number, pad = 1.25): Required<CameraState> {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2, zoom: Math.min(width / (r.w * pad), height / (r.h * pad)), rotate: 0 };
}

/** A decaying shake starting at `at`: add the offset to your camera when something lands hard. */
export function shake(t: number, at: number, o: { amp?: number; dur?: number; freq?: number } = {}): { x: number; y: number } {
  const dur = o.dur ?? 0.35;
  const u = progress(t, at, at + dur);
  if (u <= 0 || u >= 1) return { x: 0, y: 0 };
  const k = (o.amp ?? 14) * (1 - u) ** 2;
  const w = (t - at) * (o.freq ?? 34) * Math.PI * 2;
  return { x: Math.sin(w) * k, y: Math.cos(w * 1.3) * k * 0.7 };
}

// ---------------------------------------------------------------------------------------------------- timeline

export type Transition = 'cut' | 'fade' | 'push-left' | 'push-right' | 'push-up' | 'push-down' | 'zoom';

export interface Shot {
  /** look it up later with timeline.start('name') */
  name?: string;
  /** length in beats of the timeline's tempo; or give `dur` in seconds */
  beats?: number;
  /** seconds */
  dur?: number;
  /**
   * t is seconds since this shot began (it keeps running a little past `dur` while the next shot moves in).
   * tf is the same clock for the frame being drawn rather than the blur sample: use it for text that changes in steps.
   */
  draw: (ctx: CanvasRenderingContext2D, t: number, info: FrameInfo, tf: number) => void;
  /** how this shot arrives; the first shot ignores it. Default 'cut'. */
  transition?: Transition;
  /** seconds, for transitions other than 'cut'; default 0.5, or one beat when the timeline has a tempo */
  transitionDur?: number;
  /** the transition's length in beats; wins over transitionDur */
  transitionBeats?: number;
}

export interface Timeline {
  duration: number;
  /** pass straight to scene({ cuts }) */
  cuts: number[];
  /** when each shot starts */
  starts: number[];
  start(name: string): number;
  /** the tempo given to timeline(), if any */
  tempo?: number;
  /** seconds at beat n, when the timeline has a tempo */
  beat(n: number): number;
  /** pass straight to scene({ draw }) */
  draw: (ctx: CanvasRenderingContext2D, t: number, info: FrameInfo) => void;
}

/**
 * Shots played one after another. A 'cut' is a hard cut (declared for you); the other transitions keep both shots on
 * screen while one gives way to the other, so the clip plays as continuous video.
 */
export function timeline(shots: readonly Shot[], size: { width: number; height: number; tempo?: number }): Timeline {
  const spb = size.tempo ? 60 / size.tempo : 0;
  const lens = shots.map((s, i) => {
    const d = s.beats !== undefined ? (spb ? s.beats * spb : NaN) : s.dur;
    if (!(d! > 0)) throw new Error(`timeline: shot ${s.name ?? i} needs dur, or beats with timeline(..., { tempo })`);
    return d!;
  });
  const starts: number[] = [];
  let acc = 0;
  for (const d of lens) {
    starts.push(acc);
    acc += d;
  }
  const duration = acc;
  const cuts = shots.map((s, i) => (i > 0 && (s.transition ?? 'cut') === 'cut' ? starts[i] : -1)).filter(c => c > 0);
  const tdur = (i: number) => {
    if (i === 0 || (shots[i].transition ?? 'cut') === 'cut') return 0;
    const s = shots[i];
    const want = s.transitionBeats !== undefined && spb ? s.transitionBeats * spb : (s.transitionDur ?? (spb || 0.5));
    return Math.min(want, lens[i], lens[i - 1]);
  };
  const { width: W, height: H } = size;

  function indexAt(t: number): number {
    let i = shots.length - 1;
    while (i > 0 && t < starts[i]) i--;
    return i;
  }

  function draw(ctx: CanvasRenderingContext2D, t: number, info: FrameInfo): void {
    const i = indexAt(t);
    const d = tdur(i);
    const u = d > 0 ? progress(t, starts[i], starts[i] + d) : 1;
    const one = (k: number) => {
      ctx.save();
      shots[k].draw(ctx, t - starts[k], info, info.frame / info.fps - starts[k]);
      ctx.restore();
    };
    if (u >= 1) return one(i);
    const kind = shots[i].transition as Exclude<Transition, 'cut'>;
    const e = ease.inOutExpo(u);
    const dirs: Record<string, [number, number]> = { 'push-left': [-1, 0], 'push-right': [1, 0], 'push-up': [0, -1], 'push-down': [0, 1] };
    if (kind === 'fade') {
      one(i - 1);
      ctx.save();
      ctx.globalAlpha *= ease.inOutCubic(u);
      one(i);
      ctx.restore();
    } else if (kind === 'zoom') {
      ctx.save();
      ctx.globalAlpha *= 1 - e;
      ctx.translate(W / 2, H / 2);
      ctx.scale(1 + 0.8 * e, 1 + 0.8 * e);
      ctx.translate(-W / 2, -H / 2);
      one(i - 1);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha *= e;
      ctx.translate(W / 2, H / 2);
      ctx.scale(0.6 + 0.4 * e, 0.6 + 0.4 * e);
      ctx.translate(-W / 2, -H / 2);
      one(i);
      ctx.restore();
    } else {
      const [dx, dy] = dirs[kind];
      ctx.save();
      ctx.translate(dx * W * e, dy * H * e);
      one(i - 1);
      ctx.restore();
      ctx.save();
      ctx.translate(-dx * W * (1 - e), -dy * H * (1 - e));
      one(i);
      ctx.restore();
    }
  }

  return {
    duration,
    cuts,
    starts,
    start(name: string): number {
      const i = shots.findIndex(s => s.name === name);
      if (i < 0) throw new Error(`timeline: no shot named "${name}"`);
      return starts[i];
    },
    tempo: size.tempo,
    beat(n: number): number {
      if (!spb) throw new Error('timeline: beat() needs timeline(..., { tempo })');
      return n * spb;
    },
    draw,
  };
}
