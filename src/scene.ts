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
   * Draw the scene at time t (seconds). Must be a pure function of t: workers render frames out of order,
   * and motion blur draws several instants per frame.
   */
  draw: (ctx: CanvasRenderingContext2D, t: number, info: FrameInfo) => void | Promise<void>;
  /** hard cuts, in seconds. Motion blur never mixes the two sides of a cut. */
  cuts?: number[];
  /**
   * Optional: the furthest anything on screen travels between t0 and t1, in scene units.
   * When given, each frame takes only as many blur samples as its motion needs.
   */
  motion?: (t0: number, t1: number) => number;
  /**
   * The soundtrack: synthesised effects by time, voice files, a music bed. Mixed and added to the video on render,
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
  return Object.freeze({ ...spec, fps, background: spec.background ?? '#000', cuts, __shutter: 1 as const });
}

export function isScene(x: unknown): x is Scene {
  return !!x && typeof x === 'object' && (x as Scene).__shutter === 1;
}

/** Total frames at a given fps. */
export const frameCount = (s: Pick<Scene, 'duration'>, fps: number): number => Math.round(s.duration * fps);
