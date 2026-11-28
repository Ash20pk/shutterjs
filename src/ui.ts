// UI as material: a small layout engine and a set of painters for rebuilding an interface on the canvas, so a product
// can be shown without recording a screen. Lay boxes out once, get every element's rectangle back by name, and aim
// moves at them: the pointer travels to rects.send, the camera frames rects.chart.
import type { CanvasRenderingContext2D, Image } from 'skia-canvas';
import { clamp } from './anim.js';
import type { Rect } from './moves.js';

// ---------------------------------------------------------------------------------------------------- layout

export interface Box {
  /** name to find this box's rectangle by */
  id?: string;
  /** how children are placed; default 'col' */
  dir?: 'row' | 'col';
  /** fixed size in scene units; left out, the box shares what is left with its siblings */
  w?: number;
  h?: number;
  /** share of the leftover space relative to siblings; default 1 */
  grow?: number;
  gap?: number;
  /** one number, or [vertical, horizontal] */
  pad?: number | [number, number];
  /** across the direction of flow; default 'stretch' */
  align?: 'start' | 'center' | 'end' | 'stretch';
  /** along the direction of flow, when children do not fill it; default 'start' */
  justify?: 'start' | 'center' | 'end' | 'between';
  children?: Box[];
}

export type Rects = Record<string, Rect>;

/** Place a tree of boxes inside a frame. Returns the rectangle of every box that has an id. */
export function layout(root: Box, frame: Rect): Rects {
  const out: Rects = {};
  const place = (b: Box, r: Rect): void => {
    if (b.id) out[b.id] = r;
    const kids = b.children ?? [];
    if (!kids.length) return;
    const [pv, ph] = Array.isArray(b.pad) ? b.pad : [b.pad ?? 0, b.pad ?? 0];
    const inner = { x: r.x + ph, y: r.y + pv, w: r.w - 2 * ph, h: r.h - 2 * pv };
    const row = b.dir === 'row';
    const gap = b.gap ?? 0;
    const mainSize = row ? inner.w : inner.h;
    const crossSize = row ? inner.h : inner.w;
    const fixed = kids.map(k => (row ? k.w : k.h));
    const used = fixed.reduce<number>((a, v) => a + (v ?? 0), 0) + gap * (kids.length - 1);
    const grow = kids.reduce((a, k, i) => a + (fixed[i] === undefined ? k.grow ?? 1 : 0), 0);
    const spare = Math.max(0, mainSize - used);
    const sizes = kids.map((k, i) => fixed[i] ?? (spare * (k.grow ?? 1)) / grow);
    const left = grow > 0 ? 0 : spare;
    const justify = b.justify ?? 'start';
    let pos = (row ? inner.x : inner.y) + (justify === 'center' ? left / 2 : justify === 'end' ? left : 0);
    const between = justify === 'between' && kids.length > 1 ? left / (kids.length - 1) : 0;
    kids.forEach((k, i) => {
      const want = row ? k.h : k.w;
      const align = b.align ?? 'stretch';
      const cross = want ?? crossSize;
      const off = want === undefined || align === 'start' || align === 'stretch' ? 0 : align === 'center' ? (crossSize - cross) / 2 : crossSize - cross;
      place(k, row
        ? { x: pos, y: inner.y + off, w: sizes[i], h: cross }
        : { x: inner.x + off, y: pos, w: cross, h: sizes[i] });
      pos += sizes[i] + gap + between;
    });
  };
  place(root, frame);
  return out;
}

// ---------------------------------------------------------------------------------------------------- theme

export interface Theme {
  bg: string;
  surface: string;
  raised: string;
  line: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  good: string;
  bad: string;
  radius: number;
  /** font family for every painter */
  font: string;
}

export const themes: Record<'light' | 'dark', Theme> = {
  light: {
    bg: '#f4f5f7', surface: '#ffffff', raised: '#eef0f3', line: '#dfe2e7', text: '#14171c', muted: '#6b7280',
    accent: '#2f6bff', onAccent: '#ffffff', good: '#1faa6b', bad: '#e5484d', radius: 16, font: 'sans-serif',
  },
  dark: {
    bg: '#0d0f14', surface: '#171a21', raised: '#21252e', line: '#2c313c', text: '#eef0f4', muted: '#8a92a0',
    accent: '#5b8cff', onAccent: '#ffffff', good: '#3ecf8e', bad: '#ff6369', radius: 16, font: 'sans-serif',
  },
};

type C = CanvasRenderingContext2D;

const font = (th: Theme, size: number, weight: number | string = 400) => `${weight} ${size}px ${th.font}`;

function ellipsis(ctx: C, s: string, max: number): string {
  if (ctx.measureText(s).width <= max) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(s.slice(0, mid) + '…').width <= max) lo = mid;
    else hi = mid - 1;
  }
  return s.slice(0, lo) + '…';
}

// ---------------------------------------------------------------------------------------------------- painters

export interface PanelOptions {
  fill?: string;
  stroke?: string;
  radius?: number;
  /** 0 to 1: how strong the drop shadow is */
  shadow?: number;
  theme?: Theme;
}

/** A rounded surface: cards, sidebars, sheets. */
export function panel(ctx: C, r: Rect, o: PanelOptions = {}): void {
  const th = o.theme ?? themes.light;
  ctx.save();
  if (o.shadow) {
    ctx.shadowColor = `rgba(0,0,0,${0.28 * o.shadow})`;
    ctx.shadowBlur = 40 * o.shadow;
    ctx.shadowOffsetY = 14 * o.shadow;
  }
  ctx.fillStyle = o.fill ?? th.surface;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, o.radius ?? th.radius);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (o.stroke !== 'none') {
    ctx.strokeStyle = o.stroke ?? th.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

export interface LabelOptions {
  size?: number;
  weight?: number | string;
  color?: string;
  align?: 'left' | 'center' | 'right';
  theme?: Theme;
}

/** One line of text, vertically centred in its box, cut off with an ellipsis if it does not fit. */
export function label(ctx: C, r: Rect, text: string, o: LabelOptions = {}): void {
  const th = o.theme ?? themes.light;
  const size = o.size ?? Math.min(r.h * 0.6, 32);
  ctx.save();
  ctx.font = font(th, size, o.weight ?? 500);
  ctx.fillStyle = o.color ?? th.text;
  ctx.textBaseline = 'middle';
  ctx.textAlign = o.align ?? 'left';
  const x = o.align === 'center' ? r.x + r.w / 2 : o.align === 'right' ? r.x + r.w : r.x;
  ctx.fillText(ellipsis(ctx, text, r.w), x, r.y + r.h / 2 + size * 0.04);
  ctx.restore();
}

export interface ButtonOptions {
  /** 'solid' (default), 'soft' or 'ghost' */
  kind?: 'solid' | 'soft' | 'ghost';
  /** 0 to 1: how far it is pressed in. Feed it pulse(t, pressTime). */
  pressed?: number;
  fill?: string;
  color?: string;
  size?: number;
  theme?: Theme;
}

/** A button that squashes when pressed. */
export function button(ctx: C, r: Rect, text: string, o: ButtonOptions = {}): void {
  const th = o.theme ?? themes.light;
  const kind = o.kind ?? 'solid';
  const k = 1 - 0.05 * clamp(o.pressed ?? 0);
  ctx.save();
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.scale(k, k);
  ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
  ctx.fillStyle = o.fill ?? (kind === 'solid' ? th.accent : kind === 'soft' ? th.raised : 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(th.radius, r.h / 2));
  ctx.fill();
  if (o.pressed) {
    ctx.fillStyle = `rgba(0,0,0,${0.14 * clamp(o.pressed)})`;
    ctx.fill();
  }
  label(ctx, r, text, { size: o.size ?? r.h * 0.38, weight: 600, align: 'center', color: o.color ?? (kind === 'solid' ? th.onAccent : th.text), theme: th });
  ctx.restore();
}

export interface FieldOptions {
  placeholder?: string;
  /** 0 to 1: draws the focus ring */
  focus?: number;
  /** scene time, to blink the caret; leave out for no caret */
  caret?: number;
  size?: number;
  theme?: Theme;
}

/** A text input. Type into it with typed(text, frameTime(info), at). */
export function field(ctx: C, r: Rect, value: string, o: FieldOptions = {}): void {
  const th = o.theme ?? themes.light;
  const size = o.size ?? r.h * 0.36;
  const padX = r.h * 0.34;
  ctx.save();
  ctx.fillStyle = th.surface;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(th.radius, r.h / 2));
  ctx.fill();
  ctx.lineWidth = 1.5 + 2 * clamp(o.focus ?? 0);
  ctx.strokeStyle = o.focus ? th.accent : th.line;
  ctx.globalAlpha *= o.focus ? 0.35 + 0.65 * clamp(o.focus) : 1;
  ctx.stroke();
  ctx.restore();
  const inner = { x: r.x + padX, y: r.y, w: r.w - 2 * padX, h: r.h };
  label(ctx, inner, value || o.placeholder || '', { size, weight: 400, color: value ? th.text : th.muted, theme: th });
  if (o.caret !== undefined && Math.floor(o.caret * 2) % 2 === 0) {
    ctx.save();
    ctx.font = font(th, size, 400);
    const w = Math.min(inner.w, ctx.measureText(value).width);
    ctx.fillStyle = th.accent;
    ctx.fillRect(inner.x + w + 3, r.y + r.h / 2 - size * 0.6, 3, size * 1.2);
    ctx.restore();
  }
}

/** A chat bubble, text wrapped inside. `side` picks the corner the tail sits on. Returns the height it used. */
export function bubble(ctx: C, r: Rect, text: string, o: { side?: 'left' | 'right'; fill?: string; color?: string; size?: number; theme?: Theme } = {}): number {
  const th = o.theme ?? themes.light;
  const size = o.size ?? 30;
  const pad = size * 0.7;
  const right = o.side === 'right';
  ctx.save();
  ctx.font = font(th, size, 400);
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? line + ' ' + w : w;
    if (line && ctx.measureText(next).width > r.w - 2 * pad) {
      lines.push(line);
      line = w;
    } else {
      line = next;
    }
  }
  lines.push(line);
  const bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + 2 * pad;
  const bh = lines.length * size * 1.3 + pad * 1.3;
  const bx = right ? r.x + r.w - bw : r.x;
  ctx.fillStyle = o.fill ?? (right ? th.accent : th.raised);
  ctx.beginPath();
  const rad = Math.min(size * 0.8, bh / 2);
  ctx.roundRect(bx, r.y, bw, bh, right ? [rad, rad, rad * 0.25, rad] : [rad, rad, rad, rad * 0.25]);
  ctx.fill();
  ctx.fillStyle = o.color ?? (right ? th.onAccent : th.text);
  ctx.textBaseline = 'alphabetic';
  lines.forEach((l, i) => ctx.fillText(l, bx + pad, r.y + pad * 0.65 + size + i * size * 1.3 - size * 0.12));
  ctx.restore();
  return bh;
}

/** A round avatar with initials. */
export function avatar(ctx: C, r: Rect, initials: string, o: { fill?: string; theme?: Theme } = {}): void {
  const th = o.theme ?? themes.light;
  const d = Math.min(r.w, r.h);
  ctx.save();
  ctx.fillStyle = o.fill ?? th.accent;
  ctx.beginPath();
  ctx.arc(r.x + r.w / 2, r.y + r.h / 2, d / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  label(ctx, r, initials, { size: d * 0.4, weight: 600, align: 'center', color: th.onAccent, theme: th });
}

/** A switch. `on` runs 0 (off) to 1 (on): animate it with a spring. */
export function toggle(ctx: C, r: Rect, on: number, o: { theme?: Theme } = {}): void {
  const th = o.theme ?? themes.light;
  const u = clamp(on);
  const h = Math.min(r.h, r.w * 0.6);
  const y = r.y + (r.h - h) / 2;
  ctx.save();
  ctx.fillStyle = th.raised;
  ctx.beginPath();
  ctx.roundRect(r.x, y, r.w, h, h / 2);
  ctx.fill();
  ctx.globalAlpha *= u;
  ctx.fillStyle = th.good;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(r.x + h / 2 + (r.w - h) * on, y + h / 2, h / 2 - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A progress bar, filled to `u`. */
export function bar(ctx: C, r: Rect, u: number, o: { fill?: string; track?: string; theme?: Theme } = {}): void {
  const th = o.theme ?? themes.light;
  ctx.save();
  ctx.fillStyle = o.track ?? th.raised;
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, r.h / 2);
  ctx.fill();
  const w = Math.max(r.h, r.w * clamp(u));
  if (u > 0) {
    ctx.fillStyle = o.fill ?? th.accent;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, w, r.h, r.h / 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Grey placeholder lines: content that is there but is not the point. */
export function skeleton(ctx: C, r: Rect, lines = 3, o: { theme?: Theme; height?: number } = {}): void {
  const th = o.theme ?? themes.light;
  const h = o.height ?? Math.min(18, r.h / (lines * 1.8));
  const step = lines > 1 ? (r.h - h) / (lines - 1) : 0;
  const widths = [1, 0.86, 0.62, 0.93, 0.48, 0.78];
  ctx.save();
  ctx.fillStyle = th.raised;
  for (let i = 0; i < lines; i++) {
    ctx.beginPath();
    ctx.roundRect(r.x, r.y + i * step, r.w * widths[i % widths.length], h, h / 2);
    ctx.fill();
  }
  ctx.restore();
}

export type IconName = 'check' | 'close' | 'plus' | 'search' | 'arrow-right' | 'arrow-up' | 'play' | 'heart' | 'star' | 'send' | 'menu' | 'bell' | 'user' | 'spark';

/** A line icon in a box of `size` centred on (x, y). */
export function icon(ctx: C, name: IconName, x: number, y: number, size: number, color = '#14171c'): void {
  const s = size / 24;
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (...p: number[]) => {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
  };
  switch (name) {
    case 'check': line(4.5, 12.5, 9.5, 17.5, 19.5, 6.5); break;
    case 'close': line(6, 6, 18, 18); line(18, 6, 6, 18); break;
    case 'plus': line(12, 5, 12, 19); line(5, 12, 19, 12); break;
    case 'menu': line(4, 7, 20, 7); line(4, 12, 20, 12); line(4, 17, 20, 17); break;
    case 'arrow-right': line(4, 12, 20, 12); line(13, 5, 20, 12, 13, 19); break;
    case 'arrow-up': line(12, 20, 12, 4); line(5, 11, 12, 4, 19, 11); break;
    case 'search':
      ctx.beginPath();
      ctx.arc(10.5, 10.5, 6, 0, Math.PI * 2);
      ctx.stroke();
      line(15, 15, 20, 20);
      break;
    case 'play':
      ctx.beginPath();
      ctx.moveTo(7, 4.5);
      ctx.lineTo(20, 12);
      ctx.lineTo(7, 19.5);
      ctx.closePath();
      ctx.fill();
      break;
    case 'send':
      ctx.beginPath();
      ctx.moveTo(3.5, 11);
      ctx.lineTo(20.5, 3.5);
      ctx.lineTo(13, 20.5);
      ctx.lineTo(10.5, 13.5);
      ctx.closePath();
      ctx.fill();
      break;
    case 'heart':
      ctx.beginPath();
      ctx.moveTo(12, 20);
      ctx.bezierCurveTo(2, 13, 4, 5, 9, 5);
      ctx.bezierCurveTo(10.6, 5, 11.6, 6, 12, 7.2);
      ctx.bezierCurveTo(12.4, 6, 13.4, 5, 15, 5);
      ctx.bezierCurveTo(20, 5, 22, 13, 12, 20);
      ctx.fill();
      break;
    case 'star':
    case 'spark': {
      const pts = name === 'star' ? 5 : 4;
      const inner = name === 'star' ? 4 : 2.6;
      ctx.beginPath();
      for (let i = 0; i < pts * 2; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / pts;
        const rr = i % 2 ? inner : 9.5;
        ctx.lineTo(12 + Math.cos(a) * rr, 12 + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'bell':
      ctx.beginPath();
      ctx.moveTo(5, 17);
      ctx.bezierCurveTo(7, 15, 6, 11, 6.5, 9.5);
      ctx.bezierCurveTo(7.3, 6.5, 9.5, 5, 12, 5);
      ctx.bezierCurveTo(14.5, 5, 16.7, 6.5, 17.5, 9.5);
      ctx.bezierCurveTo(18, 11, 17, 15, 19, 17);
      ctx.closePath();
      ctx.stroke();
      line(10.5, 20, 13.5, 20);
      break;
    case 'user':
      ctx.beginPath();
      ctx.arc(12, 8.5, 3.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(12, 22, 8, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------- frames

/** An app window with a title bar. Returns the rectangle of its content area. */
export function appWindow(ctx: C, r: Rect, o: { title?: string; url?: string; bar?: number; shadow?: number; theme?: Theme } = {}): Rect {
  const th = o.theme ?? themes.light;
  const bh = o.bar ?? 56;
  panel(ctx, r, { theme: th, shadow: o.shadow ?? 1, fill: th.bg, radius: 18 });
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, bh, [18, 18, 0, 0]);
  ctx.fillStyle = th.surface;
  ctx.fill();
  ctx.fillStyle = th.line;
  ctx.fillRect(r.x, r.y + bh - 1.5, r.w, 1.5);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(r.x + 28 + i * 24, r.y + bh / 2, 7.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
  if (o.url) {
    const u = { x: r.x + r.w * 0.22, y: r.y + bh * 0.2, w: r.w * 0.56, h: bh * 0.6 };
    panel(ctx, u, { theme: th, fill: th.raised, stroke: 'none', radius: u.h / 2 });
    label(ctx, u, o.url, { size: bh * 0.3, align: 'center', color: th.muted, theme: th });
  } else if (o.title) {
    label(ctx, { x: r.x, y: r.y, w: r.w, h: bh }, o.title, { size: bh * 0.32, weight: 600, align: 'center', color: th.muted, theme: th });
  }
  return { x: r.x, y: r.y + bh, w: r.w, h: r.h - bh };
}

/** A phone. Returns the rectangle of its screen. Clip to it with `clip` while drawing the screen's content. */
export function phone(ctx: C, r: Rect, o: { body?: string; screen?: string; shadow?: number } = {}): Rect {
  const rad = r.w * 0.14;
  const bez = r.w * 0.035;
  ctx.save();
  ctx.shadowColor = `rgba(0,0,0,${0.35 * (o.shadow ?? 1)})`;
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = o.body ?? '#0b0c0f';
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, rad);
  ctx.fill();
  ctx.restore();
  const s = { x: r.x + bez, y: r.y + bez, w: r.w - 2 * bez, h: r.h - 2 * bez };
  ctx.save();
  ctx.fillStyle = o.screen ?? '#ffffff';
  ctx.beginPath();
  ctx.roundRect(s.x, s.y, s.w, s.h, rad - bez);
  ctx.fill();
  ctx.fillStyle = o.body ?? '#0b0c0f';
  ctx.beginPath();
  ctx.roundRect(r.x + r.w / 2 - r.w * 0.15, s.y + r.w * 0.03, r.w * 0.3, r.w * 0.075, r.w * 0.04);
  ctx.fill();
  ctx.restore();
  return s;
}

/** Draw inside a rounded box and nowhere else: screen content, a cropped screenshot. */
export function clip(ctx: C, r: Rect, radius: number, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, radius);
  ctx.clip();
  draw();
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------- pictures

/**
 * Draw a picture (a screenshot, a logo, an SVG, loaded with loadImage in setup) so it fills a box, cropped to fit.
 * `focus` picks which part survives the crop: [0.5, 0] keeps the top.
 */
export function cover(ctx: C, img: Image, r: Rect, o: { radius?: number; focus?: [number, number] } = {}): void {
  const k = Math.max(r.w / img.width, r.h / img.height);
  const sw = r.w / k;
  const sh = r.h / k;
  const [fx, fy] = o.focus ?? [0.5, 0.5];
  clip(ctx, r, o.radius ?? 0, () => ctx.drawImage(img, (img.width - sw) * fx, (img.height - sh) * fy, sw, sh, r.x, r.y, r.w, r.h));
}

/** Draw a picture whole inside a box, centred. Returns where it landed. */
export function contain(ctx: C, img: Image, r: Rect): Rect {
  const k = Math.min(r.w / img.width, r.h / img.height);
  const d = { x: r.x + (r.w - img.width * k) / 2, y: r.y + (r.h - img.height * k) / 2, w: img.width * k, h: img.height * k };
  ctx.drawImage(img, d.x, d.y, d.w, d.h);
  return d;
}

/**
 * Where a region of a picture ends up on screen. `region` is in the picture's own pixels, `placed` is the rectangle the
 * picture was drawn into (what `contain` returns). Use it to aim the pointer or the camera at part of a screenshot.
 */
export function regionOf(img: { width: number; height: number }, placed: Rect, region: Rect): Rect {
  const kx = placed.w / img.width;
  const ky = placed.h / img.height;
  return { x: placed.x + region.x * kx, y: placed.y + region.y * ky, w: region.w * kx, h: region.h * ky };
}
