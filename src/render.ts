// The coordinator: starts workers, hands out chunks of frames as workers free up, stitches the segments, adds sound.
import { fork, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultShutter, type ShutterOptions } from './engine.js';
import { checkFfmpeg, convert, stitch } from './ffmpeg.js';
import { hasSound, writeSoundtrack } from './sound.js';
import type { FormatName } from './scene.js';
import type { FromWorker, ToWorker } from './worker.js';

export interface RenderOptions {
  /** output .mp4 */
  out: string;
  /** pixel density: 2 renders a 1080x1920 scene at 2160x3840 */
  scale?: number;
  /** override the scene's fps */
  fps?: number;
  shutter?: Partial<ShutterOptions>;
  /** worker processes; default half the CPU cores (they share one GPU, more is slower) */
  workers?: number;
  /** draw on the GPU (Metal / Vulkan); default true */
  gpu?: boolean;
  /** frame range [from, to) */
  from?: number;
  to?: number;
  /** frames per chunk handed to a worker; default: enough chunks to keep every worker busy, 60 frames at most */
  chunk?: number;
  crf?: number;
  preset?: string;
  /** downscale the encoded video, e.g. render at scale 2 and resize to the scene size for supersampling */
  resize?: [number, number];
  /** soundtrack to mux in */
  audio?: string;
  /** for .gif output: width in pixels (default 540) and frames a second (default 20) */
  gifWidth?: number;
  gifFps?: number;
  /** for scenes exported as a function of the format: 'tall' (default), 'wide' or 'square' */
  format?: FormatName;
  /** false leaves the scene's own sound out */
  sound?: boolean;
  onProgress?: (p: Progress) => void;
}

export interface Progress {
  done: number;
  total: number;
  elapsed: number;
}

export interface RenderResult {
  out: string;
  frames: number;
  width: number;
  height: number;
  fps: number;
  seconds: number;
  samples: number;
  stills: number;
  renderer: string;
}

const WORKER = fileURLToPath(new URL('./worker.js', import.meta.url));

function needsStripTypes(file: string): boolean {
  if (!/\.(ts|mts)$/.test(file)) return false;
  const [maj, min] = process.versions.node.split('.').map(Number);
  return maj < 23 || (maj === 23 && min < 6);
}

class Worker {
  private proc: ChildProcess;
  private waiting: ((m: FromWorker) => void) | null = null;
  private failed: ((e: Error) => void) | null = null;

  constructor(scene: string) {
    this.proc = fork(WORKER, [], {
      execArgv: needsStripTypes(scene) ? ['--experimental-strip-types', '--no-warnings'] : [],
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    this.proc.on('message', (m: FromWorker) => {
      if (m.type === 'error') this.failed?.(new Error('worker: ' + m.message));
      else this.waiting?.(m);
    });
    this.proc.on('exit', code => {
      if (code) this.failed?.(new Error(`worker exited with code ${code}`));
    });
  }

  ask<T extends FromWorker>(m: ToWorker): Promise<T> {
    return new Promise((res, rej) => {
      this.waiting = r => res(r as T);
      this.failed = rej;
      this.proc.send(m);
    });
  }

  stop(): void {
    if (this.proc.connected) this.proc.disconnect();
  }
}

function engineOptions(o: RenderOptions, gpu: boolean) {
  return { scale: o.scale ?? 1, fps: o.fps, gpu, shutter: { ...defaultShutter, ...o.shutter } };
}

export async function render(scene: string, o: RenderOptions): Promise<RenderResult> {
  checkFfmpeg();
  const t0 = performance.now();
  const n = Math.max(1, o.workers ?? Math.floor(os.cpus().length / 2));
  const gpu = o.gpu ?? true;
  const workers = Array.from({ length: n }, () => new Worker(scene));
  const out = path.resolve(o.out);
  const tmp = fs.mkdtempSync(path.join(path.dirname(out), '.shutter-'));
  try {
    const ready = await Promise.all(workers.map(w => w.ask<Extract<FromWorker, { type: 'ready' }>>({ type: 'init', scene, format: o.format, engine: engineOptions(o, gpu) })));
    const meta = ready[0];
    const from = Math.max(0, o.from ?? 0);
    const to = Math.min(meta.frames, o.to ?? meta.frames);
    if (to <= from) throw new Error(`empty frame range [${from}, ${to})`);
    // short clips need small chunks or some workers never get one; long clips settle at 60
    const size = Math.max(1, Math.round(o.chunk ?? Math.min(60, Math.max(8, Math.ceil((to - from) / (n * 4))))));
    const chunks: { from: number; to: number; file: string }[] = [];
    for (let a = from; a < to; a += size) {
      chunks.push({ from: a, to: Math.min(to, a + size), file: path.join(tmp, `seg${String(chunks.length).padStart(5, '0')}.mp4`) });
    }
    const encode = { crf: o.crf ?? 16, preset: o.preset ?? 'medium', resize: o.resize };
    let next = 0;
    let done = 0;
    let samples = 0;
    let stills = 0;
    await Promise.all(workers.map(async w => {
      while (next < chunks.length) {
        const c = chunks[next++];
        const r = await w.ask<Extract<FromWorker, { type: 'chunk' }>>({ type: 'chunk', ...c, encode });
        done += c.to - c.from;
        samples += r.samples;
        stills += r.stills;
        o.onProgress?.({ done, total: to - from, elapsed: (performance.now() - t0) / 1000 });
      }
    }));
    const list = path.join(tmp, 'list.txt');
    fs.writeFileSync(list, chunks.map(c => `file '${c.file.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
    // an audio file given to render wins; otherwise the scene's own sound spec is mixed
    let audio = o.audio ? path.resolve(o.audio) : undefined;
    if (!audio && o.sound !== false && hasSound(meta.sound)) audio = writeSoundtrack(meta.sound, meta.duration, path.join(tmp, 'mix.wav'));
    const direct = /\.(mp4|mov|m4v)$/i.test(out);
    const video = direct ? out : path.join(tmp, "final.mp4");
    stitch(list, video, (to - from) / meta.fps, audio, from / meta.fps);
    if (!direct) convert(video, out, { gifWidth: o.gifWidth, gifFps: o.gifFps });
    return {
      out, frames: to - from, width: o.resize?.[0] ?? meta.width, height: o.resize?.[1] ?? meta.height, fps: meta.fps,
      seconds: (performance.now() - t0) / 1000, samples, stills, renderer: meta.renderer,
    };
  } finally {
    workers.forEach(w => w.stop());
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Render one motion-blurred frame to a PNG. `at` is in seconds. */
export async function still(scene: string, at: number, file: string, o: Omit<RenderOptions, 'out'> = {}): Promise<string> {
  const w = new Worker(scene);
  try {
    const meta = await w.ask<Extract<FromWorker, { type: 'ready' }>>({ type: 'init', scene, format: o.format, engine: engineOptions(o as RenderOptions, o.gpu ?? true) });
    const frame = Math.min(meta.frames - 1, Math.max(0, Math.round(at * meta.fps)));
    await w.ask({ type: 'still', frame, file: path.resolve(file) });
    return path.resolve(file);
  } finally {
    w.stop();
  }
}

export interface SheetOptions extends Omit<RenderOptions, 'out'> {
  /** how many frames, spread evenly over the clip; default 12 */
  count?: number;
  /** explicit times in seconds, instead of `count` */
  at?: number[];
  /** frames per row; default 4 */
  cols?: number;
  /** width of one frame on the sheet, in pixels; default 360 */
  thumb?: number;
}

/**
 * A contact sheet: frames from across the clip in one PNG, each labelled with its time.
 * One look tells you whether the whole clip reads, without opening the video.
 */
export async function sheet(scene: string, file: string, o: SheetOptions = {}): Promise<string> {
  const out = path.resolve(file);
  const tmp = fs.mkdtempSync(path.join(path.dirname(out), '.shutter-'));
  const w = new Worker(scene);
  try {
    const meta = await w.ask<Extract<FromWorker, { type: 'ready' }>>({ type: 'init', scene, format: o.format, engine: engineOptions(o as RenderOptions, o.gpu ?? true) });
    const count = Math.max(1, Math.round(o.count ?? 12));
    const times = o.at?.length ? o.at : Array.from({ length: count }, (_, i) => ((i + 0.5) * meta.duration) / count);
    const cols = Math.max(1, Math.min(times.length, Math.round(o.cols ?? 4)));
    const rows = Math.ceil(times.length / cols);
    const tw = Math.round(o.thumb ?? 360);
    const th = Math.round((tw * meta.height) / meta.width);
    const pad = 12;
    const label = 34;
    const { Canvas, loadImage } = await import('skia-canvas');
    const canvas = new Canvas(pad + cols * (tw + pad), pad + rows * (th + label + pad), { gpu: false });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#16181d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '22px sans-serif';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < times.length; i++) {
      const frame = Math.min(meta.frames - 1, Math.max(0, Math.round(times[i] * meta.fps)));
      const png = path.join(tmp, `f${i}.png`);
      await w.ask({ type: 'still', frame, file: png });
      const x = pad + (i % cols) * (tw + pad);
      const y = pad + Math.floor(i / cols) * (th + label + pad);
      ctx.drawImage(await loadImage(png), x, y, tw, th);
      ctx.fillStyle = '#e6e8ec';
      ctx.fillText(`${(frame / meta.fps).toFixed(2)}s`, x + 2, y + th + label / 2);
    }
    await canvas.toFile(out);
    return out;
  } finally {
    w.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
