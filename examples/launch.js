// A 10 second launch clip for a made-up app, built only from the library's moves: kinetic type for the hook, a rebuilt
// phone UI as the material, a pointer whose press causes everything that follows, a camera push on the result, an end
// card, and a soundtrack placed on the same times as the pictures.
// Render it:  npx shutter render examples/launch.js --out launch.mp4
import {
  scene, timeline, kinetic, enter, pose, pulse, pointer, drawPointer, ripple, cameraPath, frameOn, camera,
  counter, typed, tickOn, underline, springAt, progress, ease, ui, layout, themes, shake,
} from 'shutterjs';

const W = 1080;
const H = 1920;
const INK = '#0d0f14';
const WARM = '#ffb347';
const th = themes.light;

// ---- shot 2 times, in seconds since the shot starts. Pictures and sounds both read these.
const TYPE = 0.55; // typing the amount starts
const AMOUNT = '84.00';
const PRESS = 2.2; // the pointer presses Split
const PUSH = 3.9; // the camera has arrived on the result
const PEOPLE = [
  { name: 'Maya', initials: 'M', fill: '#5b8cff' },
  { name: 'Leo', initials: 'L', fill: '#3ecf8e' },
  { name: 'Ines', initials: 'I', fill: '#ff8a5b' },
];

// ---- the phone and everything in it, laid out once
const PHONE = { x: 210, y: 300, w: 660, h: 1240 };
const SCREEN = { x: PHONE.x + 23, y: PHONE.y + 23, w: PHONE.w - 46, h: PHONE.h - 46 };
const R = layout({
  pad: [40, 36], gap: 26, children: [
    { h: 70 },
    { id: 'title', h: 60 },
    { id: 'field', h: 104 },
    { id: 'people', gap: 18, h: 3 * 118 + 2 * 18, children: PEOPLE.map((_, i) => ({ id: `p${i}`, h: 118 })) },
    {},
    { id: 'split', h: 116 },
    { h: 20 },
  ],
}, SCREEN);
const BTN = { x: R.split.x + R.split.w / 2, y: R.split.y + R.split.h / 2 };
const STOPS = [
  { at: 1.25, x: 900, y: 1560 },
  { at: PRESS, x: BTN.x + 40, y: BTN.y + 8, press: true },
];

function hook(ctx, t) {
  // open with the words already arriving: frame 0 is never empty
  const drift = 1 + 0.012 * t;
  ctx.translate(W / 2, H / 2);
  ctx.scale(drift, drift);
  ctx.translate(-W / 2, -H / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 118px sans-serif';
  kinetic(ctx, 'Splitting the bill', W / 2, 800, t, { at: -0.22, gap: 0.09 });
  kinetic(ctx, 'takes one tap.', W / 2, 950, t, { at: 0.75, gap: 0.11, accent: { one: WARM }, move: a => enter.pop({ at: a }) });
  PEOPLE.forEach((p, i) => {
    const r = { x: W / 2 - 210 + i * 150, y: 1090, w: 120, h: 120 };
    pose(ctx, enter.pop({ at: 1.35 + i * 0.1 })(t), r.x + 60, r.y + 60, () => ui.avatar(ctx, r, p.initials, { fill: p.fill, theme: th }));
  });
}

function app(ctx, t, info, tf) {
  const result = { x: R.people.x - 10, y: R.people.y - 10, w: R.people.w + 20, h: R.people.h + 20 };
  const cam = cameraPath([{ at: 0, x: W / 2, y: H / 2 }, { at: PUSH, dur: 0.9, ...frameOn(result, W, H, 1.45) }], t);
  const sh = shake(t, PRESS, { amp: 7, dur: 0.25 });
  ctx.save();
  camera(ctx, { ...cam, x: cam.x + sh.x, y: cam.y + sh.y, zoom: cam.zoom * (1 + 0.006 * t) }, W, H);

  pose(ctx, enter.rise({ at: -0.1, distance: 260 })(t), W / 2, H / 2, () => {
    const screen = ui.phone(ctx, PHONE, { screen: th.bg });
    ui.clip(ctx, screen, 70, () => {
      ui.label(ctx, R.title, 'Dinner', { size: 52, weight: 700, theme: th });

      const value = typed(AMOUNT, tf, TYPE, 8);
      ui.field(ctx, R.field, value && '$ ' + value, { placeholder: 'Amount', focus: progress(t, TYPE - 0.2, TYPE), caret: tf < PRESS ? tf : undefined, size: 44, theme: th });

      PEOPLE.forEach((p, i) => {
        const r = R[`p${i}`];
        const at = PRESS + 0.08 + i * 0.12;
        const kick = 1 + 0.035 * pulse(t, at, 0.3);
        pose(ctx, { x: 0, y: 0, rotate: 0, alpha: 1, scale: kick }, r.x + r.w / 2, r.y + r.h / 2, () => {
          ui.panel(ctx, r, { theme: th, stroke: 'none' });
          ui.avatar(ctx, { x: r.x + 20, y: r.y + 19, w: 80, h: 80 }, p.initials, { fill: p.fill, theme: th });
          ui.label(ctx, { x: r.x + 124, y: r.y, w: 220, h: r.h }, p.name, { size: 38, weight: 600, theme: th });
          const share = counter(tf, at, 0.7, 0, 28);
          ui.label(ctx, { x: r.x + r.w - 290, y: r.y, w: 200, h: r.h }, '$' + share.toFixed(2), { size: 40, weight: 700, align: 'right', color: tf < at ? th.muted : th.text, theme: th });
          ctx.strokeStyle = th.good;
          ctx.lineWidth = 7;
          tickOn(ctx, r.x + r.w - 50, r.y + r.h / 2, 40, progress(t, at + 0.6, at + 0.85));
        });
      });

      ui.button(ctx, R.split, 'Split 3 ways', { pressed: pulse(t, PRESS - 0.04, 0.26), size: 42, theme: th });
      ripple(ctx, BTN.x + 40, BTN.y + 8, t, PRESS, { radius: 150, color: '#ffffff' });
    });
  });
  drawPointer(ctx, pointer(STOPS, t), { size: 76 });
  ctx.restore();
}

function endCard(ctx, t) {
  const drift = 1 + 0.015 * t;
  ctx.translate(W / 2, H / 2);
  ctx.scale(drift, drift);
  ctx.translate(-W / 2, -H / 2);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 230px sans-serif';
  pose(ctx, enter.land({ at: 0.15 })(t), W / 2, 860, () => ctx.fillText('Tally', W / 2, 930));
  ctx.font = '600 62px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  const line = kinetic(ctx, 'Split it in one tap', W / 2, 1060, t, { at: 0.55, gap: 0.08 });
  ctx.strokeStyle = WARM;
  ctx.lineWidth = 9;
  underline(ctx, W / 2 - line.width / 2, 1092, line.width, ease.outCubic(progress(t, 1.15, 1.6)), 3);
}

const tl = timeline([
  { name: 'hook', dur: 2.5, draw: hook },
  { name: 'app', dur: 5.1, draw: app, transition: 'push-up', transitionDur: 0.55 },
  { name: 'end', dur: 2.4, draw: endCard, transition: 'zoom', transitionDur: 0.5 },
], { width: W, height: H });

const A = tl.start('app');
const E = tl.start('end');

export default scene({
  width: W,
  height: H,
  duration: tl.duration,
  fps: 30,
  background: INK,
  cuts: tl.cuts,
  draw: tl.draw,
  motion(t0, t1) {
    // the transitions, the phone rising, the pointer's trip and the camera push are the fast things
    const p0 = pointer(STOPS, t0 - A);
    const p1 = pointer(STOPS, t1 - A);
    const c0 = cameraPath([{ at: 0, x: W / 2, y: H / 2 }, { at: PUSH, dur: 0.9, x: W / 2, y: 900, zoom: 1.45 }], t0 - A);
    const c1 = cameraPath([{ at: 0, x: W / 2, y: H / 2 }, { at: PUSH, dur: 0.9, x: W / 2, y: 900, zoom: 1.45 }], t1 - A);
    const rise = 260 * Math.abs(springAt(t1, A - 0.1, { stiffness: 220, damping: 20 }) - springAt(t0, A - 0.1, { stiffness: 220, damping: 20 }));
    return Math.max(tl.motion(t0, t1), Math.hypot(p1.x - p0.x, p1.y - p0.y), Math.abs(c1.y - c0.y) + Math.abs(c1.zoom - c0.zoom) * 600, rise, 60 * (t1 - t0) * 30 * 0.1);
  },
  sound: {
    events: [
      { at: 0.0, sound: 'pop', gain: 0.35 },
      { at: 0.75, sound: 'pop', gain: 0.4, pitch: 1.2 },
      ...PEOPLE.map((_, i) => ({ at: 1.35 + i * 0.1, sound: 'blip', gain: 0.3, pitch: 1 + i * 0.12, pan: -0.3 + i * 0.3 })),
      { at: A - 0.12, sound: 'whoosh', gain: 0.5, dur: 0.6 },
      ...[...AMOUNT].map((_, i) => ({ at: A + TYPE + i / 8, sound: 'key', gain: 0.4 })),
      { at: A + PRESS - 0.03, sound: 'click', gain: 0.7 },
      { at: A + PRESS, sound: 'thud', gain: 0.45 },
      ...PEOPLE.map((_, i) => ({ at: A + PRESS + 0.08 + i * 0.12, sound: 'pop', gain: 0.45, pitch: 1 + i * 0.15 })),
      { at: A + PRESS + 0.95, sound: 'chime', gain: 0.4 },
      { at: A + PUSH - 0.85, sound: 'swell', gain: 0.25, dur: 0.85 },
      { at: E - 0.1, sound: 'whoosh', gain: 0.55, dur: 0.55 },
      { at: E + 0.3, sound: 'thud', gain: 0.6 },
      { at: E + 1.15, sound: 'rise', gain: 0.3, dur: 0.5 },
    ],
  },
});
