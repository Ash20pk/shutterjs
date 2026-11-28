// The pacing check: watches the clip at low resolution and reports what a viewer would feel but a still frame hides.
// Dead stretches, pops that should have been cuts or transitions, a clip that is mostly held frames, an empty first frame, moments that land without a sound.
import { createEngine, defaultShutter, loadScene } from './engine.js';
import type { FormatName } from './scene.js';

export interface CheckOptions {
  /** longest stretch where nothing moves before it is flagged, seconds; default 1.2 */
  maxStill?: number;
  format?: FormatName;
  /** width the clip is watched at; default 240 */
  width?: number;
  gpu?: boolean;
}

export interface Finding {
  level: 'error' | 'warn' | 'note';
  /** seconds */
  at: number;
  /** end of the stretch, for findings that cover one */
  to?: number;
  code: 'empty-open' | 'still' | 'pop' | 'static' | 'silent-hit' | 'late-start' | 'no-sound';
  message: string;
}

export interface CheckResult {
  ok: boolean;
  duration: number;
  fps: number;
  /** share of the clip in which nothing moves, 0 to 1 */
  stillShare: number;
  /** times where the picture changes most: where sounds belong */
  hits: number[];
  /** how much of the picture changed on each frame, 0 to 1 */
  activity: number[];
  findings: Finding[];
}

const BARS = ' ▁▂▃▄▅▆▇█';

/** The activity of a clip as one line of text, `cols` wide. */
export function sparkline(activity: readonly number[], cols = 60): string {
  const out: string[] = [];
  for (let c = 0; c < cols; c++) {
    const a = Math.floor((c * activity.length) / cols);
    const b = Math.max(a + 1, Math.floor(((c + 1) * activity.length) / cols));
    let m = 0;
    for (let i = a; i < b && i < activity.length; i++) m = Math.max(m, activity[i]);
    out.push(BARS[Math.min(8, Math.ceil(Math.sqrt(m) * 8))]);
  }
  return out.join('');
}

export async function check(sceneFile: string, o: CheckOptions = {}): Promise<CheckResult> {
  const scene = await loadScene(sceneFile, o.format);
  const scale = Math.min(1, (o.width ?? 240) / scene.width);
  const engine = await createEngine(scene, { scale, gpu: o.gpu ?? true, shutter: { ...defaultShutter, angle: 0 } });
  const { fps, frames } = engine;
  const px = engine.width * engine.height;
  const maxStill = o.maxStill ?? 1.2;
  const findings: Finding[] = [];
  const activity: number[] = [0];

  let prev = new Uint8ClampedArray(await engine.capture(0, 0));
  // the first frame: how much of it is not the flat background (the colour of its own top-left pixel)
  let filled = 0;
  for (let p = 0; p < px; p++) {
    if (Math.abs(prev[p * 4] - prev[0]) + Math.abs(prev[p * 4 + 1] - prev[1]) + Math.abs(prev[p * 4 + 2] - prev[2]) > 24) filled++;
  }
  if (filled / px < 0.004) {
    findings.push({ level: 'warn', at: 0, code: 'empty-open', message: 'the first frame is empty: open on the subject already there and moving, a viewer decides in the first second' });
  }

  for (let f = 1; f < frames; f++) {
    const cur = await engine.capture(f / fps, f);
    let changed = 0;
    for (let p = 0; p < px; p++) {
      const i = p * 4;
      if (Math.abs(cur[i] - prev[i]) + Math.abs(cur[i + 1] - prev[i + 1]) + Math.abs(cur[i + 2] - prev[i + 2]) > 30) changed++;
    }
    activity.push(changed / px);
    prev = new Uint8ClampedArray(cur);
  }
  engine.dispose();

  const isCut = (f: number) => scene.cuts.some(c => Math.abs(Math.round(c * fps) - f) <= 1);
  const STILL = 0.0004;

  // stretches where nothing moves
  let stillFrames = 0;
  let run = 0;
  const closeRun = (endFrame: number) => {
    const len = run / fps;
    if (len >= maxStill) {
      const a = (endFrame - run) / fps;
      const last = endFrame >= frames - 1;
      findings.push({
        level: last && len < 2.5 ? 'note' : 'warn', at: a, to: endFrame / fps, code: 'still',
        message: last
          ? `the last ${len.toFixed(1)}s is a still frame: fine as an end card, long for anything else`
          : `nothing moves for ${len.toFixed(1)}s: keep something alive (a drift, a count, the next thing arriving early)`,
      });
    }
    run = 0;
  };
  for (let f = 1; f < frames; f++) {
    if (activity[f] < STILL) {
      run++;
      stillFrames++;
    } else if (run) {
      closeRun(f - 1);
    }
  }
  if (run) closeRun(frames - 1);
  const stillShare = frames > 1 ? stillFrames / (frames - 1) : 0;

  // a late start
  const firstMove = activity.findIndex((a, i) => i > 0 && a >= STILL);
  if (firstMove > 0 && firstMove / fps > 0.5 && !findings.some(x => x.code === 'still' && x.at < 0.1)) {
    findings.push({ level: 'warn', at: 0, to: firstMove / fps, code: 'late-start', message: `nothing moves until ${(firstMove / fps).toFixed(1)}s: start in motion` });
  }

  // pops: most of the picture replaced in one frame with stillness on both sides, and not a declared cut
  let pops = 0;
  for (let f = 1; f < frames; f++) {
    if (activity[f] < 0.3 || isCut(f)) continue;
    const before = f > 1 ? activity[f - 1] : 0;
    const after = f + 1 < frames ? activity[f + 1] : 0;
    if (before < 0.02 && after < 0.02) {
      pops++;
      findings.push({
        level: 'error', at: f / fps, code: 'pop',
        message: `${Math.round(activity[f] * 100)}% of the picture is replaced in one frame with no move into it: declare it in cuts if it is a cut, otherwise give it a transition`,
      });
    }
  }

  // hits: local peaks of change, at least 0.25s apart
  const hits: number[] = [];
  const order = activity.map((a, f) => [a, f] as const).filter(([a]) => a > 0.08).sort((x, y) => y[0] - x[0]);
  for (const [, f] of order) {
    if (hits.every(h => Math.abs(h - f / fps) >= 0.25)) hits.push(f / fps);
    if (hits.length >= 24) break;
  }
  hits.sort((a, b) => a - b);

  // static: mostly held frames, and what change there is arrives as jumps
  const moving = activity.filter(a => a >= STILL).length;
  const jumps = scene.cuts.length + pops;
  if (frames / fps >= 3 && stillShare > 0.6) {
    findings.push({
      level: 'error', at: 0, code: 'static',
      message: `${Math.round(stillShare * 100)}% of the clip is still frames${jumps ? ` joined by ${jumps} cut${jumps > 1 ? 's' : ''}` : ''}: most of it is held frames, so it will feel like stills, not video. Stagger what arrives, link shots with a transition or a morph, keep the camera drifting`,
    });
  } else if (frames / fps >= 3 && jumps >= 3 && moving / frames < 0.5) {
    findings.push({ level: 'warn', at: 0, code: 'static', message: `${jumps} cuts and movement on under half the frames: it will feel like stills, not video` });
  }

  // sound
  const events = scene.sound?.events ?? [];
  const hasAny = events.length > 0 || !!scene.sound?.voice?.length || !!scene.sound?.music;
  if (!hasAny) {
    findings.push({ level: 'note', at: 0, code: 'no-sound', message: 'no sound declared: add scene({ sound: { events } }) and put a sound on each hit listed below' });
  } else if (events.length) {
    for (const c of scene.cuts) {
      if (!events.some(e => Math.abs(e.at - c) <= 0.15 || (e.at < c && e.at + (e.dur ?? 0.4) >= c - 0.05))) {
        findings.push({ level: 'note', at: c, code: 'silent-hit', message: `the cut at ${c.toFixed(2)}s lands with no sound` });
      }
    }
  }

  findings.sort((a, b) => a.at - b.at);
  return { ok: !findings.some(f => f.level === 'error'), duration: scene.duration, fps, stillShare, hits, activity, findings };
}

/** The result as text for a terminal. */
export function report(r: CheckResult): string {
  const lines = [
    `${r.duration.toFixed(1)}s at ${r.fps} fps, ${Math.round(r.stillShare * 100)}% still`,
    `0s ${sparkline(r.activity)} ${r.duration.toFixed(1)}s`,
    `hits: ${r.hits.map(h => h.toFixed(2)).join(' ') || 'none'}`,
  ];
  for (const f of r.findings) {
    const when = f.to !== undefined ? `${f.at.toFixed(2)}-${f.to.toFixed(2)}s` : `${f.at.toFixed(2)}s`;
    lines.push(`${f.level.toUpperCase().padEnd(5)} ${when.padEnd(13)} ${f.message}`);
  }
  lines.push(r.ok ? 'ok' : 'failed');
  return lines.join('\n');
}
