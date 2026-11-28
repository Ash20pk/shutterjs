// The parts every launch video has: a hook line set big, a pill ("Now live"), a callout pointing at a feature,
// a wordmark, and an end card with the name, the line and where to go.
import type { CanvasRenderingContext2D, Image } from 'skia-canvas';
import { clamp, ease, progress } from './anim.js';
import { alpha, type Look } from './look.js';
import { arrowOn, enter, fitFont, reveal, pose, wrapLines, type Anim, type Rect } from './animate.js';

type C = CanvasRenderingContext2D;

export interface HeadlineOptions {
  /** where the block sits: the box it is centred in (pass the format's `safe` area, or part of it) */
  box: Rect;
  /** largest font size; it shrinks until the longest line fits. Default 150 */
  size?: number;
  weight?: number;
  at?: number;
  gap?: number;
  by?: 'word' | 'char' | 'line';
  align?: 'left' | 'center';
  /** words set in the accent colour */
  accent?: string[];
  colour?: string;
  move?: (at: number, index: number) => Anim;
  out?: number;
}

/**
 * A headline: big, tight, sized to fit its box, arriving a word at a time. Lines break where you put "\n".
 * Returns the box the type takes up and when it has all arrived.
 */
export function headline(ctx: C, text: string, t: number, look: Look, o: HeadlineOptions): { rect: Rect; size: number; end: number } {
  const lines = text.split('\n');
  const weight = o.weight ?? 800;
  const tmpl = `${weight} {}px ${look.font}`;
  let size = o.size ?? 150;
  for (const l of lines) size = Math.min(size, fitFont(ctx, l, o.box.w / 0.97, size, tmpl));
  const lh = size * 1.06;
  size = Math.min(size, Math.floor((o.box.h / (lines.length * 1.06)) || size));
  const align = o.align ?? 'center';
  const total = lines.length * lh;
  const y0 = o.box.y + (o.box.h - total) / 2 + size * 0.82;
  const x = align === 'center' ? o.box.x + o.box.w / 2 : o.box.x;
  const gap = o.gap ?? 0.08;
  ctx.save();
  ctx.font = tmpl.replace('{}', String(size));
  ctx.letterSpacing = look.tracking(size);
  ctx.fillStyle = o.colour ?? look.ink;
  const accent = Object.fromEntries((o.accent ?? []).map(w => [w, look.accent]));
  let at = o.at ?? 0;
  let width = 0;
  let end = at;
  lines.forEach((l, i) => {
    const r = reveal(ctx, l, x, y0 + i * lh, t, { at, gap, by: o.by, align, accent, move: o.move, out: o.out });
    width = Math.max(width, r.width);
    end = r.end;
    at += (o.by === 'line' ? 1 : l.split(/\s+/).length) * gap + 0.06;
  });
  ctx.restore();
  return { rect: { x: align === 'center' ? x - width / 2 : x, y: y0 - size * 0.82, w: width, h: total }, size, end };
}

/** A small rounded label: "Now live", "New", "v2". Centred on (x, y). `u` is how far it has popped in, 0 to 1. */
export function pill(ctx: C, text: string, x: number, y: number, look: Look, o: { size?: number; solid?: boolean; dot?: boolean } = {}): Rect {
  const size = o.size ?? 34;
  ctx.save();
  ctx.font = look.type(600, size);
  const dot = o.dot ?? true;
  const w = ctx.measureText(text).width + size * 1.5 + (dot ? size * 0.7 : 0);
  const h = size * 1.9;
  const r = { x: x - w / 2, y: y - h / 2, w, h };
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, w, h, h / 2);
  ctx.fillStyle = o.solid ? look.accent : alpha(look.accent, 0.14);
  ctx.fill();
  if (!o.solid) {
    ctx.strokeStyle = alpha(look.accent, 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = o.solid ? look.onAccent : look.accent;
  if (dot) {
    ctx.beginPath();
    ctx.arc(r.x + size * 0.85, y, size * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, r.x + size * 0.75 + (dot ? size * 0.7 : 0), y + size * 0.04);
  ctx.restore();
  return r;
}

export interface CalloutOptions {
  /** when it appears */
  at: number;
  /** which side of the target the label sits on; default 'right' */
  side?: 'left' | 'right' | 'top' | 'bottom';
  /** how far from the target; default 150 */
  distance?: number;
  size?: number;
  maxWidth?: number;
  /** when it leaves (optional) */
  out?: number;
}

/**
 * Point at a feature and name it: a label with a hand-drawn arrow to a rectangle (a button, a row, a region of a
 * screenshot). The arrow draws, then the label rises.
 */
export function callout(ctx: C, target: Rect, text: string, t: number, look: Look, o: CalloutOptions): void {
  const u = progress(t, o.at, o.at + 0.45);
  if (u <= 0) return;
  const size = o.size ?? 40;
  const side = o.side ?? 'right';
  const d = o.distance ?? 150;
  const cx = target.x + target.w / 2;
  const cy = target.y + target.h / 2;
  ctx.save();
  if (o.out !== undefined) ctx.globalAlpha *= 1 - progress(t, o.out, o.out + 0.25);
  ctx.font = look.type(600, size);
  const lines = wrapLines(ctx, text, o.maxWidth ?? 420);
  const w = Math.max(...lines.map(l => ctx.measureText(l).width));
  const h = lines.length * size * 1.25;
  const edge: [number, number] = side === 'right' ? [target.x + target.w + 14, cy] : side === 'left' ? [target.x - 14, cy]
    : side === 'top' ? [cx, target.y - 14] : [cx, target.y + target.h + 14];
  const from: [number, number] = side === 'right' ? [edge[0] + d, cy - 46] : side === 'left' ? [edge[0] - d, cy - 46]
    : side === 'top' ? [cx + 60, edge[1] - d] : [cx + 60, edge[1] + d];
  ctx.strokeStyle = look.accent;
  ctx.lineWidth = 5;
  arrowOn(ctx, from, edge, ease.outCubic(u), { bend: side === 'left' || side === 'bottom' ? 0.2 : -0.2 });
  const lx = side === 'right' ? from[0] + 18 : side === 'left' ? from[0] - 18 - w : from[0] - w / 2;
  const ly = side === 'top' ? from[1] - h - 4 : side === 'bottom' ? from[1] + 14 : from[1] - h / 2 - 4;
  pose(ctx, enter.rise({ at: o.at + 0.2, distance: 24 })(t), lx + w / 2, ly + h / 2, () => {
    ctx.fillStyle = look.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => ctx.fillText(l, lx, ly + size + i * size * 1.25));
  });
  ctx.restore();
}

/**
 * A wordmark: a rounded mark with the product's initial (or a logo image) and its name. Centred on (x, y).
 * Returns its box.
 */
export function wordmark(ctx: C, name: string, x: number, y: number, size: number, look: Look, o: { logo?: Image; mark?: boolean } = {}): Rect {
  ctx.save();
  ctx.font = look.type(800, size);
  ctx.letterSpacing = look.tracking(size);
  const tw = ctx.measureText(name).width;
  const m = o.mark === false ? 0 : size * 1.05;
  const gap = m ? size * 0.32 : 0;
  const w = m + gap + tw;
  const x0 = x - w / 2;
  if (m) {
    if (o.logo) {
      const k = Math.min(m / o.logo.width, m / o.logo.height);
      ctx.drawImage(o.logo, x0 + (m - o.logo.width * k) / 2, y - (o.logo.height * k) / 2, o.logo.width * k, o.logo.height * k);
    } else {
      ctx.fillStyle = look.accent;
      ctx.beginPath();
      ctx.roundRect(x0, y - m / 2, m, m, m * 0.26);
      ctx.fill();
      ctx.fillStyle = look.onAccent;
      ctx.font = look.type(800, m * 0.62);
      ctx.letterSpacing = '0px';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name.trim()[0]?.toUpperCase() ?? '', x0 + m / 2, y + m * 0.03);
    }
  }
  ctx.font = look.type(800, size);
  ctx.letterSpacing = look.tracking(size);
  ctx.fillStyle = look.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, x0 + m + gap, y + size * 0.03);
  ctx.restore();
  return { x: x0, y: y - Math.max(m, size) / 2, w, h: Math.max(m, size) };
}

export interface EndCardOptions {
  width: number;
  height: number;
  name: string;
  /** the line under the name */
  tagline?: string;
  /** what to do next, on a solid button: 'Try it free' */
  cta?: string;
  /** where: 'tally.app' */
  url?: string;
  logo?: Image;
  /** when the card starts arriving, in the shot's own time; default 0.1 */
  at?: number;
  /** seconds between the name, the line, the button and the address; pass one beat to put each on the grid. Default 0.4 */
  step?: number;
}

/**
 * The last shot: the name lands, the line arrives, the call to action pops and the address sits under it.
 * Drift is built in, so the hold never goes still. Draw the backdrop first.
 */
export function endCard(ctx: C, t: number, look: Look, o: EndCardOptions): void {
  const { width: W, height: H } = o;
  const at = o.at ?? 0.1;
  const step = o.step ?? 0.4;
  const unit = Math.min(W, H);
  const nameSize = Math.min(unit * 0.17, (W * 0.8) / Math.max(4, o.name.length * 0.62 + 1.4));
  const tagSize = unit * 0.05;
  const rows = [nameSize * 1.2, o.tagline ? tagSize * 2.2 : 0, o.cta ? unit * 0.16 : 0, o.url ? unit * 0.07 : 0];
  let y = H / 2 - rows.reduce((a, b) => a + b, 0) / 2;
  const drift = 1 + 0.012 * Math.max(0, t - at);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(drift, drift);
  ctx.translate(-W / 2, -H / 2);

  pose(ctx, enter.land({ at })(t), W / 2, y + rows[0] / 2, () => wordmark(ctx, o.name, W / 2, y + rows[0] / 2, nameSize, look, { logo: o.logo }));
  y += rows[0];
  if (o.tagline) {
    ctx.save();
    ctx.font = look.type(500, tagSize);
    ctx.letterSpacing = look.tracking(tagSize);
    ctx.fillStyle = look.muted;
    reveal(ctx, o.tagline, W / 2, y + tagSize * 1.1, t, { at: at + step, gap: 0.06, maxWidth: W * 0.8 });
    ctx.restore();
    y += rows[1];
  }
  if (o.cta) {
    const cy = y + rows[2] / 2;
    const size = unit * 0.042;
    ctx.save();
    ctx.font = look.type(700, size);
    const bw = ctx.measureText(o.cta).width + size * 2.6;
    const bh = size * 2.5;
    pose(ctx, enter.pop({ at: at + 2 * step })(t), W / 2, cy, () => {
      ctx.shadowColor = alpha(look.accent, 0.45);
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = look.accent;
      ctx.beginPath();
      ctx.roundRect(W / 2 - bw / 2, cy - bh / 2, bw, bh, bh / 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = look.onAccent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.cta!, W / 2, cy + size * 0.04);
    });
    ctx.restore();
    y += rows[2];
  }
  if (o.url) {
    ctx.save();
    ctx.globalAlpha *= clamp(progress(t, at + 3 * step, at + 3 * step + 0.3));
    ctx.font = look.type(500, unit * 0.034);
    ctx.fillStyle = look.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(o.url, W / 2, y + rows[3] / 2);
    ctx.restore();
  }
  ctx.restore();
}
