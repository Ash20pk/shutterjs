// A worker process: loads the scene once, then renders chunks of frames into video segments on request.
import { Canvas, ImageData } from 'skia-canvas';
import { createEngine, loadScene, type Engine, type EngineOptions } from './engine.js';
import { SegmentWriter, type EncodeOptions } from './ffmpeg.js';

import type { SoundSpec } from './sound.js';
import type { FormatName } from './scene.js';

export type ToWorker =
  | { type: 'init'; scene: string; engine: EngineOptions; format?: FormatName }
  | { type: 'chunk'; from: number; to: number; file: string; encode: Omit<EncodeOptions, 'width' | 'height' | 'fps'> }
  | { type: 'still'; frame: number; file: string };

export type FromWorker =
  | { type: 'ready'; width: number; height: number; fps: number; frames: number; duration: number; renderer: string;
      sceneWidth: number; sceneHeight: number; cuts: number[]; sound?: SoundSpec }
  | { type: 'chunk'; from: number; to: number; samples: number; stills: number; ms: number }
  | { type: 'still'; file: string }
  | { type: 'error'; message: string };

const send = (m: FromWorker) => process.send!(m);
let engine: Engine | null = null;

async function handle(m: ToWorker): Promise<void> {
  if (m.type === 'init') {
    engine = await createEngine(await loadScene(m.scene, m.format), m.engine);
    send({ type: 'ready', width: engine.width, height: engine.height, fps: engine.fps, frames: engine.frames,
      duration: engine.scene.duration, renderer: engine.renderer, sceneWidth: engine.scene.width, sceneHeight: engine.scene.height,
      cuts: engine.scene.cuts, sound: engine.scene.sound });
    return;
  }
  if (!engine) throw new Error('worker not initialised');
  if (m.type === 'chunk') {
    const t0 = performance.now();
    const w = new SegmentWriter(m.file, { ...m.encode, width: engine.width, height: engine.height, fps: engine.fps });
    let samples = 0;
    let stills = 0;
    for (let f = m.from; f < m.to; f++) {
      const r = await engine.frame(f);
      samples += r.samples;
      stills += r.still ? 1 : 0;
      await w.write(r.rgb);
    }
    await w.close();
    send({ type: 'chunk', from: m.from, to: m.to, samples, stills, ms: performance.now() - t0 });
    return;
  }
  if (m.type === 'still') {
    const { rgb } = await engine.frame(m.frame);
    const n = engine.width * engine.height;
    const rgba = new Uint8ClampedArray(n * 4);
    for (let p = 0; p < n; p++) {
      rgba[p * 4] = rgb[p * 3];
      rgba[p * 4 + 1] = rgb[p * 3 + 1];
      rgba[p * 4 + 2] = rgb[p * 3 + 2];
      rgba[p * 4 + 3] = 255;
    }
    const c = new Canvas(engine.width, engine.height, { gpu: false });
    c.getContext('2d').putImageData(new ImageData(rgba, engine.width, engine.height), 0, 0);
    await c.toFile(m.file);
    send({ type: 'still', file: m.file });
  }
}

// one message at a time, in order
let queue = Promise.resolve();
process.on('message', (m: ToWorker) => {
  queue = queue.then(() => handle(m)).catch(e => {
    send({ type: 'error', message: e instanceof Error ? e.stack ?? e.message : String(e) });
  });
});
process.on('disconnect', () => {
  engine?.dispose();
  process.exit(0);
});
