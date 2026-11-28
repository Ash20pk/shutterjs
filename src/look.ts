// The look: one accent, one typeface, a background with some depth. Decide it once with brand() and every shot, the
// interface kit and the end card agree with each other.
import type { CanvasRenderingContext2D } from 'skia-canvas';
import { clamp } from './anim.js';
import type { Theme } from './ui.js';

export interface BrandOptions {
  /** the one colour that means "this product" */
  accent?: string;
  /** 'dark' (default) or 'light' */
  mode?: 'dark' | 'light';
  /** background colour; default a near-black or near-white tinted toward the accent */
  bg?: string;
  /** font family; default 'Inter', which ships with the library */
  font?: string;
  /** corner radius for surfaces */
  radius?: number;
}

export interface Look {
  mode: 'dark' | 'light';
  accent: string;
  bg: string;
  /** main text colour */
  ink: string;
  /** secondary text */
  muted: string;
  /** text on top of the accent */
  onAccent: string;
  font: string;
  /** a CSS font string: look.type(800, 120) */
  type(weight: number, size: number): string;
  /** tracking that suits a size: big type is set tighter */
  tracking(size: number): string;
  /** the same choices as a theme for the interface kit */
  theme: Theme;
}

function parse(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? [...h].map(c => c + c).join('') : h;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
const toHex = (c: number[]) => '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
/** Blend two hex colours. */
export const mixColor = (a: string, b: string, u: number): string => {
  const p = parse(a);
  const q = parse(b);
  return toHex(p.map((v, i) => v + (q[i] - v) * u));
};
/** A hex colour with opacity, as an rgba() string. */
export const alpha = (hex: string, a: number): string => {
  const [r, g, b] = parse(hex);
  return `rgba(${r},${g},${b},${a})`;
};
const luminance = (hex: string): number => {
  const [r, g, b] = parse(hex).map(v => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Decide the look once. */
export function brand(o: BrandOptions = {}): Look {
  const mode = o.mode ?? 'dark';
  const accent = o.accent ?? '#5b8cff';
  const dark = mode === 'dark';
  const bg = o.bg ?? (dark ? mixColor('#0b0c10', accent, 0.05) : mixColor('#f6f6f4', accent, 0.03));
  const ink = dark ? '#f5f6f8' : '#111318';
  const font = o.font ?? 'Inter';
  const onAccent = luminance(accent) > 0.55 ? '#111318' : '#ffffff';
  const theme: Theme = dark
    ? {
        bg: mixColor(bg, '#ffffff', 0.04), surface: mixColor(bg, '#ffffff', 0.08), raised: mixColor(bg, '#ffffff', 0.13),
        line: mixColor(bg, '#ffffff', 0.17), text: ink, muted: mixColor(ink, bg, 0.45), accent, onAccent,
        good: '#3ecf8e', bad: '#ff6369', radius: o.radius ?? 18, font,
      }
    : {
        bg: mixColor(bg, '#000000', 0.03), surface: '#ffffff', raised: mixColor('#ffffff', '#000000', 0.055),
        line: mixColor('#ffffff', '#000000', 0.11), text: ink, muted: mixColor(ink, '#ffffff', 0.45), accent, onAccent,
        good: '#1faa6b', bad: '#e5484d', radius: o.radius ?? 18, font,
      };
  return {
    mode, accent, bg, ink, muted: mixColor(ink, bg, 0.42), onAccent, font,
    type: (weight, size) => `${weight} ${size}px ${font}`,
    tracking: size => `${(-(size >= 90 ? 0.035 : size >= 48 ? 0.022 : 0.006) * size).toFixed(2)}px`,
    theme,
  };
}

export interface BackdropOptions {
  width: number;
  height: number;
  /**
   * 'glow': soft pools of the accent that drift (default). 'grid': a faint grid fading toward the edges.
   * 'dots': the same with dots. 'plain': the flat background and a vignette.
   */
  kind?: 'glow' | 'grid' | 'dots' | 'plain';
  /** 0 to 1; default 1 */
  strength?: number;
  /** a second colour for the glow; default the accent */
  tint?: string;
}

/**
 * The background, drawn first in every shot (outside any camera move, so it stays put). It moves a little on its
 * own, which keeps holds from going dead.
 */
export function backdrop(ctx: CanvasRenderingContext2D, t: number, look: Look, o: BackdropOptions): void {
  const { width: W, height: H } = o;
  const k = o.strength ?? 1;
  const kind = o.kind ?? 'glow';
  const dark = look.mode === 'dark';
  ctx.save();
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, W, H);
  const pool = (cx: number, cy: number, r: number, colour: string, a: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, alpha(colour, a));
    g.addColorStop(1, alpha(colour, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  const D = Math.max(W, H);
  if (kind === 'glow') {
    const a = (dark ? 0.26 : 0.2) * k;
    pool(W * (0.22 + 0.06 * Math.sin(t * 0.31)), H * (0.2 + 0.05 * Math.cos(t * 0.27)), D * 0.62, look.accent, a);
    pool(W * (0.82 + 0.05 * Math.cos(t * 0.23)), H * (0.78 + 0.06 * Math.sin(t * 0.29 + 1)), D * 0.58, o.tint ?? mixColor(look.accent, dark ? '#ff5ea8' : '#ffb347', 0.55), a * 0.75);
  } else if (kind === 'grid' || kind === 'dots') {
    const step = Math.round(D / 22);
    const off = (t * 6) % step;
    ctx.strokeStyle = alpha(look.ink, 0.07 * k);
    ctx.fillStyle = alpha(look.ink, 0.16 * k);
    ctx.lineWidth = 1.5;
    if (kind === 'grid') {
      ctx.beginPath();
      for (let x = -step + off; x < W + step; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
      }
      for (let y = -step + off; y < H + step; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
      }
      ctx.stroke();
    } else {
      for (let x = -step + off; x < W + step; x += step) for (let y = -step + off; y < H + step; y += step) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    // fade the pattern out toward the edges, and warm the middle
    const g = ctx.createRadialGradient(W / 2, H / 2, D * 0.12, W / 2, H / 2, D * 0.72);
    g.addColorStop(0, alpha(look.bg, 0));
    g.addColorStop(1, alpha(look.bg, 1));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    pool(W / 2, H * (0.45 + 0.03 * Math.sin(t * 0.3)), D * 0.55, look.accent, (dark ? 0.16 : 0.12) * k);
  }
  // a vignette pulls the eye to the middle
  const v = ctx.createRadialGradient(W / 2, H / 2, D * 0.35, W / 2, H / 2, D * 0.85);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, `rgba(0,0,0,${dark ? 0.42 : 0.07})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** A soft light behind something, to lift it off the background: a phone, a card, a number. */
export function glow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, colour: string, strength = 0.35): void {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, alpha(colour, strength));
  g.addColorStop(1, alpha(colour, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}
