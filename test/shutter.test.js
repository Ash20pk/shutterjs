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

test('animation: entrances settle at rest, timeline declares its cuts, layout places boxes', async () => {
  const m = await import('../dist/index.js');
  const rise = m.enter.rise({ at: 1 });
  assert.equal(rise(0.5).alpha, 0);
  const settled = rise(5);
  assert.ok(Math.abs(settled.y) < 0.01 && settled.alpha === 1 && settled.scale === 1);
  assert.equal(m.exit.fade({ at: 2, dur: 0.5 })(3).alpha, 0);

  const tl = m.timeline([
    { name: 'a', dur: 2, draw() {} },
    { name: 'b', dur: 3, draw() {}, transition: 'push-left' },
    { name: 'c', dur: 1, draw() {} },
  ], { width: 100, height: 100 });
  assert.equal(tl.duration, 6);
  assert.deepEqual(tl.cuts, [5], 'only the hard cut is declared');
  assert.equal(tl.start('b'), 2);

  const r = m.layout({ dir: 'row', gap: 10, pad: 10, children: [{ id: 'a', w: 30 }, { id: 'b' }, { id: 'c', grow: 2 }] }, { x: 0, y: 0, w: 200, h: 50 });
  assert.deepEqual(r.a, { x: 10, y: 10, w: 30, h: 30 });
  assert.deepEqual(r.b, { x: 50, y: 10, w: 43.333333333333336, h: 30 });
  assert.equal(Math.round(r.c.x + r.c.w), 190);

  const p = m.pointer([{ at: 1, x: 0, y: 0 }, { at: 2, x: 100, y: 0, press: true }], 2);
  assert.equal(Math.round(p.x), 100);
  assert.ok(p.press > 0);
  assert.equal(m.typed('hello', 0.5, 0, 4), 'he');
});

test('score: every instrument plays, keys and grids are right, grooves land on the beat, the mix is muxed', async () => {
  const m = await import('../dist/index.js');
  for (const play of m.INSTRUMENTS) {
    const s = m.voice(play, { f: 220 });
    const peak = s.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    assert.ok(peak > 0.05 && peak < 4 && s.every(Number.isFinite), play);
  }
  const am = m.parseKey('Am');
  assert.equal(Math.round(am.freq(1, 4)), 440);
  assert.equal(Math.round(am.freq(3, 4)), 523, 'minor third: C');
  assert.equal(Math.round(m.parseKey('D').freq(3, 4)), 370, 'major third: F#');
  assert.equal(Math.round(am.freq(8, 4)), 880);
  const g = m.grid(120);
  assert.equal(g.beat(3), 1.5);
  assert.equal(g.bar(2), 4);
  assert.equal(g.snap(0.74, 2), 0.75);
  const kicks = m.grooveHits({ tempo: 120, groove: 'four' }, 2).filter(h => h.play === 'kick').map(h => h.at);
  assert.deepEqual(kicks, [0, 0.5, 1, 1.5]);
  const rested = m.grooveHits({ tempo: 120, groove: { style: 'four', rest: [[1, 3]] } }, 2).filter(h => h.play === 'kick').map(h => h.at);
  assert.deepEqual(rested, [0, 1.5]);

  const spec = { tempo: 120, key: 'F', groove: 'pulse', hits: [{ beat: 1, play: 'pluck', note: 3 }, { at: 0.5, play: 'riser', len: 1, pan: 1 }] };
  const pcm = m.mix(spec, 1);
  assert.equal(pcm.length, 96000);
  assert.ok(pcm.every(v => Math.abs(v) <= 1));
  assert.deepEqual([...m.mix(spec, 0.6)], [...m.mix(spec, 0.6)], 'deterministic');
  const tl = m.timeline([{ beats: 4, draw() {} }, { beats: 2, draw() {}, transition: 'fade' }], { width: 10, height: 10, tempo: 120 });
  assert.equal(tl.duration, 3);
  assert.equal(tl.starts[1], 2);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  const sceneFile = path.join(dir, 'tiny.mjs');
  fs.writeFileSync(sceneFile, `
    import { scene } from ${JSON.stringify(path.resolve('dist/index.js'))};
    export default scene({ width: 64, height: 48, duration: 1, fps: 24, tempo: 120, sound: { hits: [{ beat: 0.5, play: 'bell' }] },
      draw(ctx, t) { ctx.fillStyle = '#fff'; ctx.fillRect(t * 40, 10, 8, 8); } });`);
  const out = path.join(dir, 'tiny.mp4');
  await render(sceneFile, { out, workers: 1 });
  const streams = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', out]).toString().trim().split(/\s+/);
  assert.deepEqual(streams.sort(), ['audio', 'video']);

  // voice lines laid end to end, and captions spread over them
  const wav = path.join(dir, 'line.wav');
  m.writeSoundtrack({ hits: [{ at: 0, play: 'riser', len: 1 }] }, 0.8, wav);
  const track = m.voiceTrack([wav, wav], { start: 0.5, gap: 0.25 });
  assert.ok(Math.abs(track.clips[1].at - 1.55) < 0.01);
  const caps = m.captionsFor(track, ['one two three four five six', 'seven'], 3);
  assert.equal(caps.length, 3);
  assert.equal(caps[0].text, 'one two three');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('check: flags jumps, off-grid cuts and flat bars; passes a clip on its grid', async () => {
  const { check } = await import('../dist/index.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  const lib = JSON.stringify(path.resolve('dist/index.js'));
  const slides = path.join(dir, 'slides.mjs');
  fs.writeFileSync(slides, `
    import { scene } from ${lib};
    export default scene({ width: 160, height: 90, duration: 4, fps: 24,
      draw(ctx, t) { ctx.fillStyle = ['#e33', '#3c3', '#36f', '#fc3'][Math.floor(t)]; ctx.fillRect(10, 10, 140, 70); } });`);
  const bad = await check(slides, { gpu: false });
  assert.equal(bad.ok, false);
  assert.equal(bad.findings.filter(f => f.code === 'jump').length, 3);
  assert.ok(bad.findings.some(f => f.code === 'no-tempo'));

  const offbeat = path.join(dir, 'offbeat.mjs');
  fs.writeFileSync(offbeat, `
    import { scene } from ${lib};
    export default scene({ width: 160, height: 90, duration: 6, fps: 24, tempo: 120, cuts: [1.1],
      draw(ctx, t) { ctx.fillStyle = t < 1.1 ? '#e33' : '#36f'; ctx.fillRect(10, 10, 140, 70); } });`);
  const off = await check(offbeat, { gpu: false });
  assert.ok(off.findings.some(f => f.code === 'cut-off-grid'));
  assert.ok(off.findings.some(f => f.code === 'flat-bar'));

  const moving = path.join(dir, 'moving.mjs');
  fs.writeFileSync(moving, `
    import { scene } from ${lib};
    export default scene({ width: 160, height: 90, duration: 3, fps: 24, tempo: 120, draw(ctx, t) { ctx.fillStyle = '#fff'; ctx.fillRect(10 + t * 40, 20, 40, 40); } });`);
  const good = await check(moving, { gpu: false });
  assert.equal(good.ok, true);
  assert.equal(good.tempo, 120);
  assert.ok(!good.findings.some(f => f.level !== 'note'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('formats: one scene function renders tall, wide and square; a GIF comes out by extension', async () => {
  const m = await import('../dist/index.js');
  assert.deepEqual(m.formatEnv('wide').pick({ tall: 1, square: 3 }), 1, 'a missing format falls back to tall');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shutter-test-'));
  const sceneFile = path.join(dir, 'multi.mjs');
  fs.writeFileSync(sceneFile, `
    import { scene, brand, backdrop, headline, endCard } from ${JSON.stringify(path.resolve('dist/index.js'))};
    export default ({ width, height, safe }) => {
      const look = brand({ accent: '#ff5a36' });
      return scene({ width, height, duration: 0.5, fps: 12, draw(ctx, t) {
        backdrop(ctx, t, look, { width, height, kind: 'grid' });
        headline(ctx, 'Ship it', t, look, { box: safe, at: -0.2 });
        endCard(ctx, t, look, { width, height, name: 'Acme', tagline: 'It works', cta: 'Try it', url: 'acme.test' });
      } });
    };`);
  for (const [format, size] of [['tall', '1080,1920'], ['wide', '1920,1080'], ['square', '1080,1080']]) {
    const out = path.join(dir, format + '.mp4');
    await render(sceneFile, { out, format, workers: 1, scale: 0.25, shutter: { angle: 0 } });
    const probe = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', out]).toString().trim();
    assert.equal(probe, size.split(',').map(n => n / 4).join(','));
  }
  const gif = path.join(dir, 'out.gif');
  await render(sceneFile, { out: gif, format: 'square', workers: 1, scale: 0.25, gifWidth: 120 });
  assert.equal(fs.readFileSync(gif).subarray(0, 3).toString(), 'GIF');

  const look = m.brand({ accent: '#ffe066', mode: 'light' });
  assert.equal(look.onAccent, '#111318', 'dark text on a light accent');
  assert.equal(look.font, 'Inter');
  assert.equal(look.type(800, 120), '800 120px Inter');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the renderer measures motion itself: fast frames get more exposures, still frames and fades get one', async () => {
  const { createEngine, scene, defaultShutter } = await import('../dist/index.js');
  const s = scene({ width: 320, height: 180, duration: 3, fps: 30,
    draw(ctx, t) {
      ctx.fillStyle = '#fff';
      if (t < 1) ctx.fillRect(20, 20, 40, 40);                       // still
      else if (t < 2) ctx.fillRect(20 + (t - 1) * 3000, 20, 40, 40); // 100 px a frame
      else { ctx.globalAlpha = t - 2; ctx.fillRect(20, 20, 40, 40); } // a fade in place
    } });
  const engine = await createEngine(s, { scale: 1, gpu: false, shutter: defaultShutter });
  const still = await engine.frame(10);
  const fast = await engine.frame(31);
  const fade = await engine.frame(75);
  engine.dispose();
  assert.equal(still.samples, 1);
  assert.equal(fade.samples, 1);
  assert.ok(fast.samples >= 5, `50 px of travel in the exposure at a 10 px gap, got ${fast.samples}`);
  // the blurred square is a streak: a pixel inside its path is partly lit, not fully
  const mid = fast.rgb[(40 * 320 + 150) * 3];
  assert.ok(mid > 20 && mid < 250, `streak brightness ${mid}`);
});
