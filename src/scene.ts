import type { CanvasRenderingContext2D } from 'skia-canvas';
import type { SoundSpec } from './sound.js';

export interface FrameInfo {
  /** the output frame this sample belongs to */
  frame: number;
  fps: number;
  width: number;
  height: number;
  duration: number;
  /** render scale: the context is already scaled by this, draw in scene units */
  scale: number;
}

export interface SceneSpec {
  /** scene units; the output is width*scale by height*scale pixels */
  width: number;
  height: number;
  /** seconds */
  duration: number;
  fps?: number;
  /** filled before every draw; default black */
  background?: string;
  /** font family name to font file path(s). Relative paths resolve against the working directory. */
  fonts?: Record<string, string | string[]>;
  /** runs once per worker before the first frame: load images, build lookup tables */
  setup?: () => void | Promise<void>;
  /**
   * Draw the scene at time t (seconds). It may depend on nothing but t: workers render frames out of order,
   * and motion blur draws several instants per frame.
   */
  draw: (ctx: CanvasRenderingContext2D, t: number, info: FrameInfo) => void | Promise<void>;
  /** beats per minute: the grid the shots, the score and the check share */
  tempo?: number;
  /** hard cuts, in seconds. Motion blur never mixes the two sides of a cut. */
  cuts?: number[];
  /**
   * The score: a groove and hits on the tempo's grid, voice files, a music bed. Mixed and added to the video on render,
   * unless an audio file is passed to render instead.
   */
  sound?: SoundSpec;
}

export interface Scene extends SceneSpec {
  fps: number;
  background: string;
  cuts: number[];
  readonly __shutter: 1;
}

export function scene(spec: SceneSpec): Scene {
  const fail = (m: string) => {
    throw new Error('shutterjs scene: ' + m);
  };
  if (!(spec.width > 0) || !(spec.height > 0)) fail('width and height must be positive');
  if (!(spec.duration > 0)) fail('duration must be positive');
  if (typeof spec.draw !== 'function') fail('draw(ctx, t) is required');
  const fps = spec.fps ?? 30;
  if (!(fps > 0)) fail('fps must be positive');
  const cuts = [...(spec.cuts ?? [])].filter(c => c > 0 && c < spec.duration).sort((a, b) => a - b);
  if (spec.tempo !== undefined && !(spec.tempo > 0)) fail('tempo must be positive');
  const sound = spec.sound && { tempo: spec.tempo, ...spec.sound };
  return Object.freeze({ ...spec, sound, fps, background: spec.background ?? '#000', cuts, __shutter: 1 as const });
}

export function isScene(x: unknown): x is Scene {
  return !!x && typeof x === 'object' && (x as Scene).__shutter === 1;
}

/** Total frames at a given fps. */
export const frameCount = (s: Pick<Scene, 'duration'>, fps: number): number => Math.round(s.duration * fps);

// ---------------------------------------------------------------------------------------------------- formats

export type FormatName = 'tall' | 'wide' | 'square';

/** The three shapes a launch needs: reels and shorts, the web and X, and feeds. */
export const FORMATS: Record<FormatName, { width: number; height: number }> = {
  tall: { width: 1080, height: 1920 },
  wide: { width: 1920, height: 1080 },
  square: { width: 1080, height: 1080 },
};

export interface FormatEnv {
  format: FormatName;
  width: number;
  height: number;
  tall: boolean;
  wide: boolean;
  square: boolean;
  /** where text and anything that must be read should stay: clear of phone UI on tall video, of edges elsewhere */
  safe: { x: number; y: number; w: number; h: number };
  /** pick a value by format: pick({ tall: 120, wide: 96, square: 100 }); a missing one falls back to `tall` */
  pick<T>(by: Partial<Record<FormatName, T>> & { tall: T }): T;
}

/** What a scene function is called with. */
export function formatEnv(format: FormatName): FormatEnv {
  const f = FORMATS[format];
  if (!f) throw new Error(`unknown format "${format}": use tall, wide or square`);
  const safe = format === 'tall' ? { x: 80, y: 250, w: 920, h: 1250 } : format === 'wide' ? { x: 120, y: 90, w: 1680, h: 900 } : { x: 80, y: 90, w: 920, h: 900 };
  return {
    format, ...f, tall: format === 'tall', wide: format === 'wide', square: format === 'square', safe,
    pick: by => by[format] ?? by.tall,
  };
}
