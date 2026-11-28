// One rendering engine: a scene, a canvas, and the shutter. Each worker process owns one.
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Canvas, FontLibrary } from 'skia-canvas';
import type { CanvasRenderingContext2D } from 'skia-canvas';
import { FORMATS, formatEnv, isScene, type FormatName, type Scene, type FrameInfo } from './scene.js';
import { createProbe } from './probe.js';
import { Accumulator, openTime, rgbaToRgb, sampleTimes, samplesFor, shotBounds } from './shutter.js';

export interface ShutterOptions {
  /** degrees; 0 turns motion blur off. Film default 180. */
  angle: number;
  /** exposures for a frame whose motion cannot be measured (something appeared or changed shape) */
  samples: number;
  /** the most exposures a single frame may take */
  samplesMax: number;
  /** how far, in output pixels, a shape may travel between one exposure and the next */
  gap: number;
}

export interface EngineOptions {
  scale: number;
  fps?: number;
  gpu: boolean;
  shutter: ShutterOptions;
}

export const defaultShutter: ShutterOptions = { angle: 180, samples: 4, samplesMax: 32, gap: 10 };

let hooked = false;

/** Inter ships with the package, so type looks the same on every machine. Scenes can use the family name 'Inter'. */
export function useBundledFonts(): void {
  if (!FontLibrary.has('Inter')) FontLibrary.use('Inter', [fileURLToPath(new URL('../fonts/Inter.woff2', import.meta.url))]);
}

/**
 * Load a scene file. Its default export is a scene, or a function that makes one for a format:
 * `export default ({ format, width, height, safe }) => scene({ width, height, ... })`.
 */
export async function loadScene(file: string, format?: FormatName): Promise<Scene> {
  if (!hooked) {
    // scenes are ES modules whatever the surrounding package.json says
    register('./esm-hook.js', import.meta.url);
    hooked = true;
  }
  useBundledFonts();
  const mod = await import(pathToFileURL(path.resolve(file)).href);
  let s = mod.default ?? mod.scene;
  if (typeof s === 'function') s = await s(formatEnv(format ?? 'tall'));
  else if (format && isScene(s) && (s.width !== FORMATS[format].width || s.height !== FORMATS[format].height)) {
    throw new Error(`${file} is a fixed ${s.width}x${s.height} scene: to render other formats, export a function, ` +
      'export default ({ width, height, format }) => scene({ width, height, ... })');
  }
  if (!isScene(s)) throw new Error(`${file}: export default scene({...}) from shutterjs`);
  return s;
}

export interface FrameResult {
  rgb: Buffer;
  samples: number;
  still: boolean;
}

export interface Engine {
  scene: Scene;
  /** output pixel size */
  width: number;
  height: number;
  fps: number;
  frames: number;
  renderer: string;
  /** one instant of the scene, RGBA */
  capture(t: number, frame: number): Promise<Uint8ClampedArray>;
  /** one finished output frame, RGB24, motion blurred */
  frame(f: number): Promise<FrameResult>;
  dispose(): void;
}

export async function createEngine(scene: Scene, opts: EngineOptions): Promise<Engine> {
  useBundledFonts();
  for (const [family, files] of Object.entries(scene.fonts ?? {})) {
    FontLibrary.use(family, (Array.isArray(files) ? files : [files]).map(f => path.resolve(f)));
  }
  await scene.setup?.();

  const scale = opts.scale;
  const fps = opts.fps ?? scene.fps;
  const W = Math.round(scene.width * scale);
  const H = Math.round(scene.height * scale);
  const pixels = W * H;
  const frames = Math.round(scene.duration * fps);
  const canvas = new Canvas(W, H, { gpu: opts.gpu });
  const sh = opts.shutter;
  const open = openTime(sh.angle, fps);
  const acc = new Accumulator(pixels);
  const probe = createProbe(scene, W, H, scale, fps);
  let ctx: CanvasRenderingContext2D = canvas.getContext('2d');

  async function capture(t: number, frame: number): Promise<Uint8ClampedArray> {
    // Resizing resets the context and drops its recorded draw list; without it the list grows every capture.
    canvas.width = W;
    ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = scene.background;
    ctx.fillRect(0, 0, scene.width, scene.height);
    const info: FrameInfo = { frame, fps, width: scene.width, height: scene.height, duration: scene.duration, scale };
    ctx.save();
    await scene.draw(ctx, t, info);
    ctx.restore();
    return ctx.getImageData(0, 0, W, H).data;
  }

  async function frame(f: number): Promise<FrameResult> {
    const t = f / fps;
    if (sh.angle <= 0) return { rgb: rgbaToRgb(await capture(t, f), pixels), samples: 1, still: false };

    // Ask the scene how far its shapes move during this exposure, and expose just often enough to cover that distance.
    const [lo, hi] = shotBounds(t, scene.cuts, scene.duration);
    const from = Math.max(lo, t - open / 2);
    const to = Math.min(hi - 1e-6, t + open / 2);
    const moved = to > from ? await probe.read(from, to, f) : { px: 0, changed: false };
    let n = moved.px < 0.75 ? 1 : samplesFor(moved.px, sh.gap, 2, sh.samplesMax);
    // something appeared, vanished or changed shape: its motion cannot be measured, so give it a fixed number
    if (moved.changed) n = Math.max(n, sh.samples);
    // nothing travels: one exposure is the frame (a fade or a colour change needs no blur)
    if (n === 1) return { rgb: rgbaToRgb(await capture(t, f), pixels), samples: 1, still: true };

    acc.reset();
    for (const s of sampleTimes(t, open, n, scene.cuts, scene.duration)) acc.add(await capture(s, f));
    return { rgb: acc.resolve(), samples: n, still: false };
  }

  return {
    scene,
    width: W,
    height: H,
    fps,
    frames,
    renderer: `${canvas.engine.renderer}${canvas.engine.api ? ' (' + canvas.engine.api + ')' : ''}`,
    capture,
    frame,
    dispose: () => canvas.dispose(),
  };
}
