// One rendering engine: a scene, a canvas, and the shutter. Each worker process owns one.
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Canvas, FontLibrary } from 'skia-canvas';
import type { CanvasRenderingContext2D } from 'skia-canvas';
import { FORMATS, formatEnv, isScene, type FormatName, type Scene, type FrameInfo } from './scene.js';
import { Accumulator, openTime, rgbaToRgb, sameBytes, sampleTimes, samplesFor } from './shutter.js';

export interface ShutterOptions {
  /** degrees; 0 turns motion blur off. Film default 180. */
  angle: number;
  /** samples per moving frame when the scene has no motion() hint */
  samples: number;
  /** bounds on the per-frame sample count when the scene has a motion() hint */
  samplesMin: number;
  samplesMax: number;
  /** target pixels between consecutive samples, with a motion() hint */
  gap: number;
}

export interface EngineOptions {
  scale: number;
  fps?: number;
  gpu: boolean;
  shutter: ShutterOptions;
}

export const defaultShutter: ShutterOptions = { angle: 180, samples: 6, samplesMin: 2, samplesMax: 32, gap: 10 };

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

    let n = sh.samples;
    if (scene.motion) {
      const travel = scene.motion(Math.max(0, t - open / 2), Math.min(scene.duration, t + open / 2));
      n = samplesFor(travel * scale, sh.gap, sh.samplesMin, sh.samplesMax);
    }
    const times = sampleTimes(t, open, n, scene.cuts, scene.duration);
    const first = await capture(times[0], f);
    if (times.length === 1) return { rgb: rgbaToRgb(first, pixels), samples: 1, still: false };
    const last = await capture(times[times.length - 1], f);
    // Nothing moved across the whole open shutter: the middle can't differ either (scenes are smooth in t).
    if (sameBytes(first, last)) return { rgb: rgbaToRgb(first, pixels), samples: 2, still: true };

    acc.reset();
    acc.add(first);
    acc.add(last);
    for (let k = 1; k < times.length - 1; k++) acc.add(await capture(times[k], f));
    return { rgb: acc.resolve(), samples: times.length, still: false };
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
