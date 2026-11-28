// The coordinator: starts workers, hands out chunks of frames as workers free up, stitches the segments, adds sound.
import { fork, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultShutter, type ShutterOptions } from './engine.js';
import { checkFfmpeg, stitch } from './ffmpeg.js';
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
    const ready = await Promise.all(workers.map(w => w.ask<Extract<FromWorker, { type: 'ready' }>>({ type: 'init', scene, engine: engineOptions(o, gpu) })));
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
    stitch(list, out, (to - from) / meta.fps, o.audio ? path.resolve(o.audio) : undefined);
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
    const meta = await w.ask<Extract<FromWorker, { type: 'ready' }>>({ type: 'init', scene, engine: engineOptions(o as RenderOptions, o.gpu ?? true) });
    const frame = Math.min(meta.frames - 1, Math.max(0, Math.round(at * meta.fps)));
    await w.ask({ type: 'still', frame, file: path.resolve(file) });
    return path.resolve(file);
  } finally {
    w.stop();
  }
}
