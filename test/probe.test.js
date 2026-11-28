// The motion probe: it must measure real movement, and not be fooled by shapes that come and go, wrap round the frame
// or move outside it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scene } from '../dist/index.js';
import { createProbe } from '../dist/probe.js';

const W = 400, H = 300;
const read = (draw, t0 = 0, t1 = 0.1) => createProbe(scene({ width: W, height: H, duration: 1, draw }), W, H, 1, 30).read(t0, t1, 0);

test('probe measures a shape that moves', async () => {
  const r = await read((ctx, t) => { ctx.fillRect(50 + 200 * t, 50, 20, 20); });
  assert.ok(Math.abs(r.px - 20) < 0.01, `px ${r.px}`);
  assert.equal(r.changed, false);
});

test('a shape drawn at one end only does not mispair the shapes after it', async () => {
  const r = await read((ctx, t) => {
    if (t > 0.05) ctx.fillRect(5, 5, 4, 4);                   // appears during the exposure
    for (let i = 0; i < 10; i++) ctx.fillRect(30 * i, 200, 10, 10);   // still
  });
  assert.equal(r.changed, true);
  assert.ok(r.px < 1, `still shapes read as moving ${r.px} px`);
});

test('a shape wrapping round the edge is not read as travel', async () => {
  const r = await read((ctx, t) => { ctx.fillRect(t < 0.05 ? 390 : 2, 100, 6, 6); ctx.fillRect(100 + 50 * t, 20, 10, 10); });
  assert.ok(r.px < 10, `wrap read as ${r.px} px`);
});

test('motion outside the frame sets no blur', async () => {
  const r = await read((ctx, t) => { ctx.fillRect(-500 + 900 * t, 100, 20, 20); ctx.fillRect(100, 100, 20, 20); });
  assert.ok(r.px < 1, `off-frame motion read as ${r.px} px`);
});
