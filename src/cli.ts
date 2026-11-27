#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { render, still } from './render.js';

const HELP = `shutter: render canvas scenes to video

  shutter render <scene.js> --out out.mp4 [options]
  shutter still  <scene.js> --at <seconds> --out frame.png [options]

options
  --scale <n>       pixel density (2 = final quality on a 1080x1920 scene)   default 1
  --fps <n>         override the scene's fps
  --shutter <deg>   shutter angle, 0 = no motion blur                         default 180
  --samples <n>     blur samples per moving frame                             default 6
  --samples-min/--samples-max/--gap   used when the scene has a motion() hint
  --workers <n>     worker processes                                          default half the cores
  --cpu             draw on the CPU instead of the GPU
  --from/--to <f>   frame range
  --resize <WxH>    downscale the encoded video
  --audio <file>    soundtrack
  --crf <n>         x264 quality                                              default 16
`;

const { values: v, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    at: { type: 'string' },
    scale: { type: 'string' },
    fps: { type: 'string' },
    shutter: { type: 'string' },
    samples: { type: 'string' },
    'samples-min': { type: 'string' },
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
    help: { type: 'boolean', short: 'h' },
  },
});

const num = (s?: string) => (s === undefined ? undefined : Number(s));
const [cmd, file] = pos;
if (v.help || !cmd || !file || !v.out) {
  process.stdout.write(HELP);
  process.exit(v.help ? 0 : 1);
}

const shutter = Object.fromEntries(
  Object.entries({ angle: num(v.shutter), samples: num(v.samples), samplesMin: num(v['samples-min']), samplesMax: num(v['samples-max']), gap: num(v.gap) })
    .filter(([, x]) => x !== undefined),
);
const resize = v.resize ? (v.resize.split('x').map(Number) as [number, number]) : undefined;
const common = { scale: num(v.scale), fps: num(v.fps), shutter, workers: num(v.workers), gpu: !v.cpu, resize };

try {
  if (cmd === 'render') {
    const r = await render(file, {
      ...common, out: v.out, from: num(v.from), to: num(v.to), chunk: num(v.chunk), audio: v.audio, crf: num(v.crf), preset: v.preset,
      onProgress: p => process.stderr.write(`\r${p.done}/${p.total} frames  ${p.elapsed.toFixed(0)}s  ${(p.done / p.elapsed).toFixed(1)} fps   `),
    });
    process.stderr.write('\n');
    console.log(`${r.out}  ${r.width}x${r.height} ${r.fps}fps  ${r.frames} frames in ${r.seconds.toFixed(1)}s  ` +
      `(${r.samples} captures, ${r.stills} still frames, ${r.renderer})`);
  } else if (cmd === 'still') {
    if (v.at === undefined) throw new Error('still needs --at <seconds>');
    console.log(await still(file, Number(v.at), v.out, common));
  } else {
    throw new Error(`unknown command "${cmd}"`);
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
