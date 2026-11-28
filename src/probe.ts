// The probe: finds out how far things move during one frame by asking the scene itself. The scene is run against a
// context whose drawing calls rasterise nothing and only note where each shape would land on the output. Run it at the
// two ends of the exposure, pair the shapes up, and the largest distance any of them covered is the frame's motion.
// The renderer uses that to decide how many exposures the frame needs. Nobody has to describe the motion by hand.
import { Canvas } from 'skia-canvas';
import type { CanvasRenderingContext2D } from 'skia-canvas';
import type { FrameInfo, Scene } from './scene.js';

export interface Reading {
  /** the furthest any shape moved, in output pixels */
  px: number;
  /** some shapes exist at one end of the exposure and not the other (something appeared, vanished or changed shape) */
  changed: boolean;
}

export interface Probe {
  read(t0: number, t1: number, frame: number): Promise<Reading>;
}

type Shape = Map<string, number[]>;

// "rect#3" -> "rect", in draw order
function byKind(s: Shape): Map<string, number[][]> {
  const out = new Map<string, number[][]>();
  for (const [key, pts] of s) {
    const kind = key.slice(0, key.lastIndexOf('#'));
    let list = out.get(kind);
    if (!list) out.set(kind, (list = []));
    list.push(pts);
  }
  return out;
}

export function createProbe(scene: Scene, width: number, height: number, scale: number, fps: number): Probe {
  const canvas = new Canvas(width, height, { gpu: false });
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D & Record<string, unknown>;
  let shapes: Shape = new Map();
  let counts = new Map<string, number>();
  let path: number[] = [];
  let parts = 0;

  // a point in the scene's current coordinates, as output pixels
  const at = (out: number[], x: number, y: number): void => {
    const m = ctx.getTransform();
    out.push(m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
  };
  const note = (kind: string, pts: number[]): void => {
    const n = counts.get(kind) ?? 0;
    counts.set(kind, n + 1);
    shapes.set(kind + '#' + n, pts);
  };
  const box = (x: number, y: number, w: number, h: number): number[] => {
    const pts: number[] = [];
    at(pts, x, y);
    at(pts, x + w, y);
    at(pts, x, y + h);
    at(pts, x + w, y + h);
    return pts;
  };
  const corner = (x: number, y: number): void => {
    at(path, x, y);
    parts++;
  };
  const outline = (): void => {
    if (path.length < 2) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < path.length; i += 2) {
      x0 = Math.min(x0, path[i]);
      x1 = Math.max(x1, path[i]);
      y0 = Math.min(y0, path[i + 1]);
      y1 = Math.max(y1, path[i + 1]);
    }
    note('path' + parts, [x0, y0, x1, y1, path[0], path[1]]);
  };
  const loose = (kind: string): void => {
    // a shape we cannot see inside (a Path2D): follow the coordinate system it is drawn in
    const pts: number[] = [];
    at(pts, 0, 0);
    at(pts, 200, 0);
    at(pts, 0, 200);
    note(kind, pts);
  };

  const stand: Record<string, (...a: any[]) => unknown> = {
    beginPath() {
      path = [];
      parts = 0;
    },
    closePath() {},
    moveTo: corner,
    lineTo: corner,
    rect(x: number, y: number, w: number, h: number) {
      path.push(...box(x, y, w, h));
      parts++;
    },
    roundRect(x: number, y: number, w: number, h: number) {
      path.push(...box(x, y, w, h));
      parts++;
    },
    arc(x: number, y: number, r: number) {
      at(path, x - r, y - r);
      at(path, x + r, y + r);
      parts++;
    },
    ellipse(x: number, y: number, rx: number, ry: number) {
      at(path, x - rx, y - ry);
      at(path, x + rx, y + ry);
      parts++;
    },
    arcTo(_x1: number, _y1: number, x2: number, y2: number) {
      corner(x2, y2);
    },
    quadraticCurveTo(_cx: number, _cy: number, x: number, y: number) {
      corner(x, y);
    },
    bezierCurveTo(_a: number, _b: number, _c: number, _d: number, x: number, y: number) {
      corner(x, y);
    },
    fill(p?: unknown) {
      if (p && typeof p === 'object') loose('shape');
      else outline();
    },
    stroke(p?: unknown) {
      if (p && typeof p === 'object') loose('shape');
      else outline();
    },
    clip() {},
    clearRect() {},
    putImageData() {},
    fillRect(x: number, y: number, w: number, h: number) {
      note('rect', box(x, y, w, h));
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      note('rect', box(x, y, w, h));
    },
    fillText(text: string, x: number, y: number) {
      note('text:' + text, box(x, y - 100, 200, 100));
    },
    strokeText(text: string, x: number, y: number) {
      note('text:' + text, box(x, y - 100, 200, 100));
    },
    drawImage(img: { width: number; height: number }, ...a: number[]) {
      note('image', a.length >= 8 ? box(a[4], a[5], a[6], a[7]) : a.length >= 4 ? box(a[0], a[1], a[2], a[3]) : box(a[0], a[1], img.width, img.height));
    },
    drawCanvas(img: { width: number; height: number }, ...a: number[]) {
      note('image', a.length >= 8 ? box(a[4], a[5], a[6], a[7]) : a.length >= 4 ? box(a[0], a[1], a[2], a[3]) : box(a[0], a[1], img.width, img.height));
    },
  };
  for (const [name, fn] of Object.entries(stand)) ctx[name] = fn;

  async function run(t: number, frame: number): Promise<Shape> {
    shapes = new Map();
    counts = new Map();
    path = [];
    parts = 0;
    ctx.reset();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const info: FrameInfo = { frame, fps, width: scene.width, height: scene.height, duration: scene.duration, scale };
    await scene.draw(ctx, t, info);
    return shapes;
  }

  return {
    async read(t0, t1, frame) {
      const a = await run(t0, frame);
      const b = await run(t1, frame);
      // Shapes are keyed by kind and draw order ("rect#57"). One shape drawn at one end of the exposure and not the
      // other shifts the order of everything after it, so shapes are paired per kind: by order when both ends drew the
      // same number, and otherwise against the nearest of the few shapes around the same place in the order. A jump
      // longer than a quarter of the frame in one exposure is not motion that blur can show (a particle wrapping round
      // the edge, a shape reused for something else): it is left out.
      const teleport = 0.25 * Math.hypot(width, height);
      const ka = byKind(a), kb = byKind(b);
      let px = 0;
      let changed = false;
      // a shape outside the frame at both ends of the exposure moves where nobody can see it, so it sets no blur
      const off = (p: number[]): boolean => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < p.length; i += 2) {
          x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
        }
        return x1 < 0 || y1 < 0 || x0 > width || y0 > height;
      };
      const dist = (p: number[], q: number[]): number => {
        let d = 0;
        for (let i = 0; i < p.length; i += 2) d = Math.max(d, Math.hypot(q[i] - p[i], q[i + 1] - p[i + 1]));
        return d;
      };
      for (const [kind, A] of ka) {
        const B = kb.get(kind) ?? [];
        if (A.length !== B.length) changed = true;
        const w = A.length === B.length ? 0 : 2 + Math.abs(A.length - B.length);
        for (let i = 0; i < A.length; i++) {
          let d = Infinity, hidden = false;
          for (let k = Math.max(0, i - w); k <= Math.min(B.length - 1, i + w); k++) {
            if (B[k].length !== A[i].length) continue;
            const dk = dist(A[i], B[k]);
            if (dk < d) { d = dk; hidden = off(A[i]) && off(B[k]); }
          }
          if (hidden) continue;
          if (!Number.isFinite(d)) changed = true;
          else if (d <= teleport) px = Math.max(px, d);   // longer: a wrap or a reused shape, which blur cannot show
        }
      }
      for (const kind of kb.keys()) if (!ka.has(kind)) changed = true;
      return { px, changed };
    },
  };
}
