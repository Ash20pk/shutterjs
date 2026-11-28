import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Accumulator, sampleTimes, shotBounds, samplesFor, spring, keys, ease, render, still } from '../dist/index.js';

test('averaging happens in linear light', () => {
  const acc = new Accumulator(1);
  acc.add(new Uint8Array([0, 0, 0, 255]));
  acc.add(new Uint8Array([255, 255, 255, 255]));
  const [r, g, b] = acc.resolve();
  // half of white in linear light is sRGB 188, not 128
  assert.equal(r, 188);
  assert.equal(g, 188);
  assert.equal(b, 188);
});

test('averaging identical samples returns them unchanged', () => {
  const acc = new Accumulator(256);
  const px = new Uint8Array(256 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) & 255));
  for (let k = 0; k < 7; k++) acc.add(px);
  const out = acc.resolve();
  for (let p = 0; p < 256; p++) assert.equal(out[p * 3], p);
});

test('samples never cross a cut', () => {
  const cuts = [2];
  assert.deepEqual(shotBounds(1.99, cuts, 4), [0, 2]);
  assert.deepEqual(shotBounds(2, cuts, 4), [2, 4]);
  const before = sampleTimes(1.995, 1 / 60, 6, cuts, 4);
  assert.ok(before.every(t => t < 2));
  assert.equal(new Set(before).size, 6, 'clipped window still gives distinct instants');
  const after = sampleTimes(2, 1 / 60, 6, cuts, 4);
  assert.ok(after.every(t => t >= 2));
  const start = sampleTimes(0, 1 / 60, 4, [], 4);
  assert.ok(start.every(t => t >= 0));
});

test('sample count follows motion', () => {
  assert.equal(samplesFor(0, 24, 2, 16), 2);
  assert.equal(samplesFor(100, 24, 2, 16), 6);
  assert.equal(samplesFor(10000, 24, 2, 16), 16);
});

test('spring starts at 0 and settles at 1', () => {
  assert.equal(spring(0), 0);
  assert.ok(Math.abs(spring(5) - 1) < 1e-4);
  assert.ok(Math.abs(spring(5, { damping: 40 }) - 1) < 1e-4, 'overdamped');
  assert.ok(Math.abs(spring(5, { damping: 2 * Math.sqrt(170) }) - 1) < 1e-4, 'critical');
  assert.ok(Math.max(...Array.from({ length: 100 }, (_, i) => spring(i / 50, { damping: 8 }))) > 1, 'underdamped overshoots');
});

test('keyframes hold outside their range', () => {
  const k = [[1, 10], [2, 20, ease.linear]];
  assert.equal(keys(k, 0), 10);
  assert.equal(keys(k, 1.5), 15);
  assert.equal(keys(k, 3), 20);
});

test('renders a small scene end to end', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  const sceneFile = path.join(dir, 'tiny.mjs');
  fs.writeFileSync(sceneFile, `
    import { scene } from ${JSON.stringify(path.resolve('dist/index.js'))};
    export default scene({ width: 64, height: 48, duration: 1, fps: 24, background: '#102030', cuts: [0.5],
      draw(ctx, t) { ctx.fillStyle = '#fff'; ctx.fillRect(t * 60, 10, 8, 8); } });`);
  const out = path.join(dir, 'tiny.mp4');
  const r = await render(sceneFile, { out, workers: 2, chunk: 7 });
  assert.equal(r.frames, 24);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries',
    'stream=nb_read_frames,width,height', '-of', 'csv=p=0', out]).toString().trim();
  assert.equal(probe, '64,48,24');
  const png = await still(sceneFile, 0.25, path.join(dir, 'f.png'));
  assert.ok(fs.statSync(png).size > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a .js scene with import/export loads inside a commonjs package', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "commonjs" }');
  fs.writeFileSync(path.join(dir, 'parts.js'), `export const size = 8;`);
  const sceneFile = path.join(dir, 'tiny.js');
  fs.writeFileSync(sceneFile, `
    import { scene } from ${JSON.stringify(path.resolve('dist/index.js'))};
    import { size } from './parts.js';
    export default scene({ width: 64, height: 48, duration: 0.5, fps: 24,
      draw(ctx, t) { ctx.fillStyle = '#fff'; ctx.fillRect(t * 60, 10, size, size); } });`);
  const r = await render(sceneFile, { out: path.join(dir, 'tiny.mp4'), workers: 1 });
  assert.equal(r.frames, 12);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a short clip is split so every worker gets a chunk', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  const sceneFile = path.join(dir, 'tiny.mjs');
  fs.writeFileSync(sceneFile, `
    import { scene } from ${JSON.stringify(path.resolve('dist/index.js'))};
    export default scene({ width: 64, height: 48, duration: 2, fps: 30,
      draw(ctx, t) { ctx.fillStyle = '#fff'; ctx.fillRect(t * 20, 10, 8, 8); } });`);
  const out = path.join(dir, 'tiny.mp4');
  const r = await render(sceneFile, { out, workers: 4 });
  assert.equal(r.frames, 60);
  const probe = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries',
    'stream=nb_read_frames', '-of', 'csv=p=0', out]).toString().trim();
  assert.equal(probe, '60');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sheet writes a contact sheet and skill installs for each agent', async () => {
  const { sheet, installSkill } = await import('../dist/index.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  const sceneFile = path.join(dir, 'tiny.mjs');
  fs.writeFileSync(sceneFile, `
    import { scene } from ${JSON.stringify(path.resolve('dist/index.js'))};
    export default scene({ width: 64, height: 48, duration: 1, fps: 24,
      draw(ctx, t) { ctx.fillStyle = '#fff'; ctx.fillRect(t * 40, 10, 8, 8); } });`);
  const png = await sheet(sceneFile, path.join(dir, 'sheet.png'), { count: 6, cols: 3, thumb: 64 });
  assert.ok(fs.statSync(png).size > 0);
  const dirs = installSkill({ cwd: dir });
  assert.equal(dirs.length, 2);
  for (const d of dirs) assert.match(fs.readFileSync(path.join(d, 'SKILL.md'), 'utf8'), /^---\nname: shutterjs\n/);
  fs.rmSync(dir, { recursive: true, force: true });
});
