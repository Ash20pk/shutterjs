// The sync check: watches the clip at low resolution and reads it against its own tempo. Where the picture changes,
// whether those changes start on the grid, whether the score plays where the picture jumps, and bars where nothing
// happens at all. Plus two things a renderer can catch that a viewer would feel: an empty opening frame, and a jump
// that is neither a declared cut nor a transition (motion blur would smear it).
import { createEngine, defaultShutter, loadScene } from './engine.js';
import type { FormatName } from './scene.js';
import { grid, scoreOnsets } from './sound.js';

export interface CheckOptions {
  /** without a tempo: longest stretch with no change before it is flagged, seconds; default 2 */
  maxFlat?: number;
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
  code: 'empty-open' | 'jump' | 'flat-bar' | 'flat' | 'off-grid' | 'cut-off-grid' | 'unscored' | 'no-tempo';
  message: string;
}

export interface CheckResult {
  ok: boolean;
  duration: number;
  fps: number;
  tempo?: number;
  /** when each change in the picture starts, seconds: what the score should land on */
  onsets: number[];
  /** share of onsets that start within a frame of an eighth note; 1 without a tempo */
  onGrid: number;
  /** how much of the picture changed on each frame, 0 to 1 */
  activity: number[];
  findings: Finding[];
}

const LEVELS = ' ▁▂▃▄▅▆▇█';

/** The activity of a clip as one line of text, `cols` wide. */
export function sparkline(activity: readonly number[], cols = 64): string {
  const out: string[] = [];
  for (let c = 0; c < cols; c++) {
    const a = Math.floor((c * activity.length) / cols);
    const b = Math.max(a + 1, Math.floor(((c + 1) * activity.length) / cols));
    let m = 0;
    for (let i = a; i < b && i < activity.length; i++) m = Math.max(m, activity[i]);
    out.push(LEVELS[Math.min(8, Math.ceil(Math.sqrt(m) * 8))]);
  }
  return out.join('');
}

/** A ruler under the sparkline: bar numbers at each downbeat. */
function ruler(duration: number, tempo: number, cols = 64): string {
  const g = grid(tempo);
  const row = Array<string>(cols).fill(' ');
  for (let b = 0; g.bar(b) < duration; b++) {
    const c = Math.min(cols - 1, Math.floor((g.bar(b) / duration) * cols));
    const label = String(b + 1);
    if (row.slice(c, c + label.length + 1).every(x => x === ' ')) for (let k = 0; k < label.length && c + k < cols; k++) row[c + k] = label[k];
    else if (row[c] === ' ') row[c] = '|';
  }
  return row.join('');
}

export async function check(sceneFile: string, o: CheckOptions = {}): Promise<CheckResult> {
  const scene = await loadScene(sceneFile, o.format);
  const scale = Math.min(1, (o.width ?? 240) / scene.width);
  const engine = await createEngine(scene, { scale, gpu: o.gpu ?? true, shutter: { ...defaultShutter, angle: 0 } });
  const { fps, frames } = engine;
  const px = engine.width * engine.height;
  const findings: Finding[] = [];
  const QUIET = 0.0004;
  const activity: number[] = [0];

  let prev = new Uint8ClampedArray(await engine.capture(0, 0));
  // the first frame: how much of it differs from the flat background (the colour of its own top-left pixel)
  let filled = 0;
  for (let p = 0; p < px; p++) {
    if (Math.abs(prev[p * 4] - prev[0]) + Math.abs(prev[p * 4 + 1] - prev[1]) + Math.abs(prev[p * 4 + 2] - prev[2]) > 24) filled++;
  }
  if (filled / px < 0.004) {
    findings.push({ level: 'warn', at: 0, code: 'empty-open', message: 'the first frame is blank: whatever the clip is about should already be on screen' });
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

  const duration = scene.duration;
  const tempo = scene.tempo ?? scene.sound?.tempo;
  const isCut = (f: number) => scene.cuts.some(c => Math.abs(Math.round(c * fps) - f) <= 1);

  // jumps: most of the picture replaced in one frame with calm on both sides, and not a declared cut
  for (let f = 1; f < frames; f++) {
    if (activity[f] < 0.3 || isCut(f)) continue;
    const before = f > 1 ? activity[f - 1] : 0;
    const after = f + 1 < frames ? activity[f + 1] : 0;
    if (before < 0.02 && after < 0.02) {
      findings.push({
        level: 'error', at: f / fps, code: 'jump',
        message: `${Math.round(activity[f] * 100)}% of the picture changes in one frame: list it in cuts if it is a cut, or give it a transition`,
      });
    }
  }

  // onsets: find each burst of change by its peak, then walk back down the rise to where it began
  const onsets: number[] = [];
  for (let f = 1; f < frames; f++) {
    const a = activity[f];
    if (a < 0.05 || a < activity[f - 1] || (f + 1 < frames && a < activity[f + 1])) continue;
    let k = f;
    while (k > 1 && activity[k - 1] <= activity[k] && activity[k - 1] > Math.max(QUIET, a * 0.04)) k--;
    const t = k / fps;
    // a second peak inside the same burst (the middle of a transition) is not a new change
    const last = onsets.length ? Math.round(onsets[onsets.length - 1] * fps) : -1;
    if (last >= 0 && Math.min(...activity.slice(last, k + 1)) > a * 0.25) continue;
    if (!onsets.length || t - onsets[onsets.length - 1] >= 0.2) onsets.push(t);
  }

  let onGrid = 1;
  if (!tempo) {
    findings.push({ level: 'note', at: 0, code: 'no-tempo', message: 'no tempo: set scene({ tempo }) and give shots beats, so the picture and the score share a grid' });
    const maxFlat = o.maxFlat ?? 2;
    let run = 0;
    for (let f = 1; f <= frames; f++) {
      if (f < frames && activity[f] < QUIET) run++;
      else {
        if (run / fps >= maxFlat && f < frames) findings.push({ level: 'warn', at: (f - run) / fps, to: f / fps, code: 'flat', message: `no change for ${(run / fps).toFixed(1)}s` });
        run = 0;
      }
    }
  } else {
    const g = grid(tempo);
    const frame = 1 / fps;
    const offBy = (t: number, div: number) => Math.abs(t - g.snap(t, div));

    // cuts belong on a beat or a half beat
    for (const c of scene.cuts) {
      if (offBy(c, 2) > frame * 0.75) {
        findings.push({ level: 'warn', at: c, code: 'cut-off-grid', message: `the cut at ${c.toFixed(2)}s is ${(offBy(c, 2) * 1000).toFixed(0)} ms off the nearest half beat (beat ${(g.at(c) + 1).toFixed(2)}): give the shots whole beats` });
      }
    }
    // changes in the picture should start on the eighths. An eased move only shows in the pixels a few frames after
    // it starts, so a change may read up to 4 frames late, but not more than 2 early.
    const eighth = g.spb / 2;
    const fits = (t: number) => {
      const lag = t - g.snap(t - 1.5 * frame, 2);
      return (lag >= -2 * frame && lag <= 4.5 * frame) || offBy(t, 2) <= 2 * frame || lag > eighth - 2 * frame;
    };
    const loose = onsets.filter(t => !fits(t));
    onGrid = onsets.length ? 1 - loose.length / onsets.length : 1;
    for (const t of loose.slice(0, 8)) {
      findings.push({ level: 'note', at: t, code: 'off-grid', message: `a change starts at beat ${(g.at(t) + 1).toFixed(2)}, between the eighths: move it to ${(Math.round(g.at(t) * 2) / 2 + 1).toFixed(1)}` });
    }

    // whole bars where nothing changes (the last bar may hold)
    const lastBar = Math.floor(g.at(duration - 1e-6) / 4);
    for (let b = 0; b < lastBar; b++) {
      const a = Math.ceil(g.bar(b) * fps);
      const z = Math.min(frames, Math.floor(g.bar(b + 1) * fps));
      if (z - a < 2) continue;
      let moving = 0;
      for (let f = Math.max(1, a); f < z; f++) if (activity[f] >= QUIET) moving++;
      if (moving === 0) findings.push({ level: 'warn', at: g.bar(b), to: g.bar(b + 1), code: 'flat-bar', message: `bar ${b + 1} has no change at all: put something on its downbeat` });
    }

    // the score should play where the picture jumps hardest
    if (scene.sound) {
      const notes = scoreOnsets({ tempo, ...scene.sound }, duration);
      const big = [...scene.cuts, ...onsets.filter(t => {
        const f = Math.round(t * fps);
        return Math.max(...activity.slice(f, f + 4)) > 0.2;
      })];
      for (const t of [...new Set(big.map(x => Math.round(x * 100) / 100))].sort((a, b) => a - b)) {
        if (!notes.some(n => t - n >= -2 * frame && t - n <= 4.5 * frame)) {
          findings.push({ level: 'note', at: t, code: 'unscored', message: `a big change at ${t.toFixed(2)}s (beat ${(g.at(t) + 1).toFixed(2)}) has no hit or groove onset under it` });
        }
      }
    }
  }

  findings.sort((a, b) => a.at - b.at);
  return { ok: !findings.some(f => f.level === 'error'), duration, fps, tempo, onsets, onGrid, activity, findings };
}

/** The result as text for a terminal. */
export function report(r: CheckResult): string {
  const lines = [
    `${r.duration.toFixed(1)}s at ${r.fps} fps` + (r.tempo ? `, ${r.tempo} bpm, ${Math.round(r.onGrid * 100)}% of changes on the grid` : ', no tempo'),
    `  ${sparkline(r.activity)}`,
  ];
  if (r.tempo) lines.push(`  ${ruler(r.duration, r.tempo)}  bars`);
  lines.push(`onsets: ${r.onsets.map(h => h.toFixed(2)).join(' ') || 'none'}`);
  for (const f of r.findings) {
    const when = f.to !== undefined ? `${f.at.toFixed(2)}-${f.to.toFixed(2)}s` : `${f.at.toFixed(2)}s`;
    lines.push(`${f.level.toUpperCase().padEnd(5)} ${when.padEnd(13)} ${f.message}`);
  }
  lines.push(r.ok ? 'ok' : 'failed');
  return lines.join('\n');
}
