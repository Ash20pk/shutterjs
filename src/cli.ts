#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { render, sheet, still } from './render.js';
import { check, report } from './check.js';
import { loadScene } from './engine.js';
import { FORMATS, type FormatName } from './scene.js';
import { hasSound, writeSoundtrack } from './sound.js';
import { installSkill, skillPath, SKILL_DIRS, type SkillTarget } from './skill.js';

const HELP = `shutter: render canvas scenes to video

  shutter render <scene.js> --out out.mp4 [options]
  shutter still  <scene.js> --at <seconds> --out frame.png [options]
  shutter sheet  <scene.js> --out sheet.png [--count 12 | --at 0.5,1,2] [--cols 4]
  shutter check  <scene.js> [--json]                    sync: changes against the tempo grid, flat bars, unscored jumps
  shutter sound  <scene.js> --out mix.wav                the scene's soundtrack on its own
  shutter skill  [--global] [--agent claude,agents]     teach your coding agent to use shutterjs
  shutter skill  --print                                 print the skill's folder

options
  --scale <n>       pixel density (2 = final quality on a 1080x1920 scene)   default 1
  --fps <n>         override the scene's fps
  --shutter <deg>   shutter angle, 0 = no motion blur                         default 180
  --samples <n>     exposures for a frame whose motion cannot be measured       default 4
  --samples-max <n> most exposures one frame may take                          default 32
  --gap <px>        pixels a shape may travel between exposures                default 10
  --workers <n>     worker processes                                          default half the cores
  --cpu             draw on the CPU instead of the GPU
  --from/--to <f>   frame range
  --resize <WxH>    downscale the encoded video
  --audio <file>    soundtrack file (replaces the scene's own sound)
  --no-sound        leave the scene's own sound out
  --crf <n>         x264 quality                                              default 16
  --format <f>      tall (1080x1920), wide (1920x1080), square (1080x1080) or all, for scenes written as a function
  --out x.gif/.webm a GIF (--gif-width 540 --gif-fps 20) or a WebM, by the file extension
  --json            print the result as one line of JSON
`;

const { values: v, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    at: { type: 'string' },
    count: { type: 'string' },
    cols: { type: 'string' },
    scale: { type: 'string' },
    fps: { type: 'string' },
    shutter: { type: 'string' },
    samples: { type: 'string' },
    'samples-max': { type: 'string' },
    gap: { type: 'string' },
    workers: { type: 'string' },
    cpu: { type: 'boolean' },
    from: { type: 'string' },
    to: { type: 'string' },
    chunk: { type: 'string' },
    resize: { type: 'string' },
    audio: { type: 'string' },
    crf: { type: 'string' },
    preset: { type: 'string' },
    json: { type: 'boolean' },
    'max-flat': { type: 'string' },
    'no-sound': { type: 'boolean' },
    format: { type: 'string', short: 'f' },
    'gif-width': { type: 'string' },
    'gif-fps': { type: 'string' },
    global: { type: 'boolean', short: 'g' },
    agent: { type: 'string' },
    print: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});

const num = (s?: string) => (s === undefined ? undefined : Number(s));
const [cmd, file] = pos;
if (v.format && v.format !== 'all' && !(v.format in FORMATS)) {
  console.error(`unknown format "${v.format}": use tall, wide, square or all`);
  process.exit(1);
}
const format = v.format && v.format !== 'all' ? (v.format as FormatName) : undefined;

function usage(code: number): never {
  process.stdout.write(HELP);
  process.exit(code);
}

if (v.help || !cmd) usage(v.help ? 0 : 1);

try {
  if (cmd === 'skill') {
    if (v.print) {
      console.log(skillPath());
    } else {
      const targets = v.agent?.split(',').map(s => s.trim()).filter(Boolean) as SkillTarget[] | undefined;
      for (const t of targets ?? []) {
        if (!(t in SKILL_DIRS)) throw new Error(`unknown agent "${t}": use ${Object.keys(SKILL_DIRS).join(' or ')}`);
      }
      for (const dir of installSkill({ global: v.global, targets })) console.log(dir);
    }
  } else if (cmd === 'check') {
    if (!file) usage(1);
    const r = await check(file, { gpu: !v.cpu, maxFlat: num(v['max-flat']), format });
    console.log(v.json ? JSON.stringify({ ...r, activity: undefined }) : report(r));
    if (!r.ok) process.exit(2);
  } else if (cmd === 'sound') {
    if (!file || !v.out) usage(1);
    const s = await loadScene(file, format);
    if (!hasSound(s.sound)) throw new Error('this scene declares no sound: add scene({ tempo, sound: { groove, hits } })');
    console.log(writeSoundtrack(s.sound, s.duration, v.out));
  } else {
    if (!file || !v.out) usage(1);
    const shutter = Object.fromEntries(
      Object.entries({ angle: num(v.shutter), samples: num(v.samples), samplesMax: num(v['samples-max']), gap: num(v.gap) })
        .filter(([, x]) => x !== undefined),
    );
    const resize = v.resize ? (v.resize.split('x').map(Number) as [number, number]) : undefined;
    const common = { scale: num(v.scale), fps: num(v.fps), shutter, workers: num(v.workers), gpu: !v.cpu, resize, format };

    if (cmd === 'render') {
      // --format all: one file per shape, named out-tall.mp4, out-wide.mp4, out-square.mp4
      const jobs: { format?: FormatName; out: string }[] = v.format === 'all'
        ? (Object.keys(FORMATS) as FormatName[]).map(f => ({ format: f, out: v.out!.replace(/(\.[^.]+)$/, `-${f}$1`) }))
        : [{ format, out: v.out }];
      for (const job of jobs) {
        const r = await render(file, {
          ...common, ...job, from: num(v.from), to: num(v.to), chunk: num(v.chunk), audio: v.audio, sound: !v['no-sound'], crf: num(v.crf), preset: v.preset,
          gifWidth: num(v['gif-width']), gifFps: num(v['gif-fps']),
          onProgress: v.json ? undefined : p => process.stderr.write(`\r${p.done}/${p.total} frames  ${p.elapsed.toFixed(0)}s  ${(p.done / p.elapsed).toFixed(1)} fps   `),
        });
        if (v.json) {
          console.log(JSON.stringify(r));
        } else {
          process.stderr.write('\n');
          console.log(`${r.out}  ${r.width}x${r.height} ${r.fps}fps  ${r.frames} frames in ${r.seconds.toFixed(1)}s  ` +
            `(${r.samples} captures, ${r.stills} still frames, ${r.renderer})`);
        }
      }
    } else if (cmd === 'still') {
      if (v.at === undefined) throw new Error('still needs --at <seconds>');
      console.log(await still(file, Number(v.at), v.out, common));
    } else if (cmd === 'sheet') {
      const at = v.at?.split(',').map(Number);
      console.log(await sheet(file, v.out, { ...common, at, count: num(v.count), cols: num(v.cols) }));
    } else {
      throw new Error(`unknown command "${cmd}"`);
    }
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
