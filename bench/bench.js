// Renders the example scenes with the default settings and prints how fast each one went.
//   npm run bench
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { render } from '../dist/index.js';

const runs = [
  { name: 'hello', scene: 'examples/hello.js', opts: {} },
  { name: 'hello, blur off', scene: 'examples/hello.js', opts: { shutter: { angle: 0 } } },
  { name: "launch (10 s, phone UI, pointer, sound)", scene: "examples/launch.js", opts: {} },
  { name: "chart", scene: 'examples/chart.js', opts: {} },
  { name: 'chart, blur off', scene: 'examples/chart.js', opts: { shutter: { angle: 0 } } },
  { name: 'chart, 2x supersampled', scene: 'examples/chart.js', opts: { scale: 2, resize: [1080, 1920] } },
];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-bench-'));
const cpu = os.cpus();
console.log(`${cpu[0].model}, ${cpu.length} cores, Node ${process.versions.node}\n`);
console.log('| scene | frames | captures | seconds | fps |');
console.log('|---|---|---|---|---|');
for (const r of runs) {
  let best = null;
  for (let i = 0; i < 3; i++) {
    const res = await render(r.scene, { ...r.opts, out: path.join(dir, 'out.mp4') });
    if (!best || res.seconds < best.seconds) best = res;
  }
  console.log(`| ${r.name} | ${best.frames} | ${best.samples} | ${best.seconds.toFixed(1)} | ${(best.frames / best.seconds).toFixed(0)} |`);
}
console.log(`\nrenderer: ${(await render(runs[0].scene, { out: path.join(dir, 'out.mp4'), to: 8 })).renderer}, best of 3`);
fs.rmSync(dir, { recursive: true, force: true });
