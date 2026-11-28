// A 10 second launch video for a made-up app, in three shapes from one file:
//   npx shutter render examples/launch.js --out launch.mp4 --format all     (tall, wide and square)
// Written on a 96 bpm grid, so a bar is 2.5 seconds: a one-bar hook, two bars of product, a one-bar end card.
// Every moment is a beat number, and the score (a groove plus hits in F major) reads the same numbers.
import {
  scene, timeline, grid, brand, backdrop, glow, headline, endCard, pill,
  enter, pose, pulse, pointer, drawPointer, ripple, shake, counter, typed, tickOn, progress, ease,
  ui, layout,
} from 'shutterjs';

const NAME = 'Tally';
const look = brand({ accent: '#6c7dff' });
const app = brand({ accent: '#6c7dff', mode: 'light' }).theme; // the phone's own interface is light
const PEOPLE = [
  { name: 'Maya', initials: 'M', fill: '#6c7dff' },
  { name: 'Leo', initials: 'L', fill: '#2fbf8a' },
  { name: 'Ines', initials: 'I', fill: '#ff8a5b' },
];
const AMOUNT = '84.00';

const TEMPO = 96;
const g = grid(TEMPO);
const b = n => g.beat(n); // beats to seconds

// beats inside the app shot; pictures and score both read these
const TYPE = 1; // typing starts
const STEP = 0.25; // a sixteenth: one typed character, one row landing
const PRESS = 3.5; // the pointer presses Split, on the 'and' of beat 4
const ROW = i => PRESS + STEP * (i + 1); // each person's share lands
const PUSH = [5, 6.5]; // the push in on the result

// the phone is designed once at 660 x 1240 and placed per format
const PW = 660;
const PH = 1240;
const SCREEN = { x: 23, y: 23, w: PW - 46, h: PH - 46 };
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

export default ({ width: W, height: H, safe, wide, pick }) => {
  // where the phone sits, and how big
  const k = pick({ tall: 1.02, wide: 0.76, square: 0.74 });
  const P = { x: pick({ tall: W / 2, wide: W * 0.7, square: W / 2 }) - (PW * k) / 2, y: H / 2 - (PH * k) / 2 + pick({ tall: 30, wide: 0, square: 0 }) };
  const world = r => ({ x: P.x + r.x * k, y: P.y + r.y * k, w: r.w * k, h: r.h * k });
  const btn = world(R.split);
  const BTN = { x: btn.x + btn.w * 0.56, y: btn.y + btn.h * 0.55 };
  const result = world(R.people);
  const pivot = { x: wide ? P.x + (PW * k) / 2 : result.x + result.w / 2, y: result.y + result.h / 2 };
  const ZOOM = pick({ tall: 1.4, wide: 1.16, square: 1.5 });
  const STOPS = [
    { at: b(2), x: pick({ tall: W * 0.86, wide: W * 0.94, square: W * 0.9 }), y: H * 0.88 },
    { at: b(PRESS), ...BTN, press: true },
  ];
  const push = t => ease.inOutCubic(progress(t, b(PUSH[0]), b(PUSH[1])));

  function hook(ctx, t) {
    const box = { x: safe.x, y: safe.y + safe.h * pick({ tall: 0.24, wide: 0.16, square: 0.18 }), w: safe.w, h: safe.h * 0.34 };
    const h = headline(ctx, 'Splitting the bill\ntakes one tap.', t, look, { box, at: -0.25, gap: 0.09, accent: ['one'], size: pick({ tall: 128, wide: 150, square: 118 }) });
    const y = h.rect.y + h.rect.h + pick({ tall: 110, wide: 90, square: 80 });
    PEOPLE.forEach((p, i) => {
      const r = { x: W / 2 - 200 + i * 140, y, w: 120, h: 120 };
      pose(ctx, enter.pop({ at: b(2 + i * STEP) })(t), r.x + 60, r.y + 60, () => ui.avatar(ctx, r, p.initials, { fill: p.fill, theme: app }));
    });
  }

  function phoneScreen(ctx, t, tf) {
    const screen = ui.phone(ctx, { x: 0, y: 0, w: PW, h: PH }, { screen: app.bg });
    ui.clip(ctx, screen, 70, () => {
      ui.label(ctx, R.title, 'Dinner', { size: 52, weight: 700, theme: app });
      const value = typed(AMOUNT, tf, b(TYPE), 1 / b(STEP));
      ui.field(ctx, R.field, value && '$ ' + value, { placeholder: 'Amount', focus: progress(t, b(TYPE) - 0.2, b(TYPE)), caret: tf < b(PRESS) ? tf : undefined, size: 44, theme: app });
      PEOPLE.forEach((p, i) => {
        const r = R[`p${i}`];
        const at = b(ROW(i));
        pose(ctx, { x: 0, y: 0, rotate: 0, alpha: 1, scale: 1 + 0.035 * pulse(t, at, 0.3) }, r.x + r.w / 2, r.y + r.h / 2, () => {
          ui.panel(ctx, r, { theme: app, stroke: 'none' });
          ui.avatar(ctx, { x: r.x + 20, y: r.y + 19, w: 80, h: 80 }, p.initials, { fill: p.fill, theme: app });
          ui.label(ctx, { x: r.x + 124, y: r.y, w: 220, h: r.h }, p.name, { size: 38, weight: 600, theme: app });
          ui.label(ctx, { x: r.x + r.w - 290, y: r.y, w: 200, h: r.h }, '$' + counter(tf, at, 0.7, 0, 28).toFixed(2),
            { size: 40, weight: 700, align: 'right', color: tf < at ? app.muted : app.text, theme: app });
          ctx.strokeStyle = app.good;
          ctx.lineWidth = 7;
          tickOn(ctx, r.x + r.w - 50, r.y + r.h / 2, 40, progress(t, b(PRESS + 2), b(PRESS + 2.5)));
        });
      });
      ui.button(ctx, R.split, 'Split 3 ways', { pressed: pulse(t, b(PRESS) - 0.04, 0.26), size: 42, theme: app });
    });
  }

  function product(ctx, t, info, tf) {
    if (wide) {
      // the wide frame has room to say what is happening, next to the phone
      pose(ctx, enter.pop({ at: b(0.5) })(t), safe.x + 110, H * 0.3, () => pill(ctx, 'Now live', safe.x + 110, H * 0.3, look, { size: 40 }));
      headline(ctx, 'Type the total.\nTap once.', t, look, { box: { x: safe.x, y: H * 0.36, w: W * 0.44, h: 300 }, align: 'left', at: b(1), size: 112 });
    }
    const u = push(t);
    const z = (1 + (ZOOM - 1) * u) * (1 + 0.006 * t);
    const sh = shake(t, b(PRESS), { amp: 7, dur: 0.25 });
    ctx.save();
    ctx.translate(pivot.x + sh.x, pivot.y + (H / 2 - pivot.y) * u + sh.y);
    ctx.scale(z, z);
    ctx.translate(-pivot.x, -pivot.y);
    pose(ctx, enter.rise({ at: -0.1, distance: 260 })(t), W / 2, H / 2, () => {
      glow(ctx, P.x + (PW * k) / 2, P.y + (PH * k) / 2, PH * k * 0.75, look.accent, 0.22);
      ctx.save();
      ctx.translate(P.x, P.y);
      ctx.scale(k, k);
      phoneScreen(ctx, t, tf);
      ctx.restore();
    });
    ripple(ctx, BTN.x, BTN.y, t, b(PRESS), { radius: 150 * k, color: '#ffffff' });
    drawPointer(ctx, pointer(STOPS, t), { size: 76 });
    ctx.restore();
  }

  const end = (ctx, t) => endCard(ctx, t, look, { width: W, height: H, name: NAME, tagline: 'Split it in one tap', cta: 'Get Tally free', url: 'tally.app', at: b(0.5), step: b(0.5) });

  const tl = timeline([
    { name: 'hook', beats: 4, draw: hook },
    { name: 'app', beats: 8, draw: product, transition: wide ? 'push-left' : 'push-up' },
    { name: 'end', beats: 4, draw: end, transition: 'zoom' },
  ], { width: W, height: H, tempo: TEMPO });
  const A = 4; // the app shot starts on beat 4 (bar 2)
  const E = 12; // the end card on beat 12 (bar 4)

  return scene({
    width: W,
    height: H,
    duration: tl.duration,
    fps: 30,
    background: look.bg,
    cuts: tl.cuts,
    draw(ctx, t, info) {
      backdrop(ctx, t, look, { width: W, height: H }); // one backdrop under every shot: transitions move the content, not the background
      tl.draw(ctx, t, info);
    },
    tempo: TEMPO,
    sound: {
      key: 'F',
      // the hook is bare; the groove drops in with the product, breathes for half a bar before the end card
      groove: { style: 'pulse', from: A, to: 15, rest: [[E - 2, E]], gain: 0.45 },
      hits: [
        { beat: 0, play: 'stab', note: 1, vel: 0.5 },
        ...PEOPLE.map((_, i) => ({ beat: 2 + i * STEP, play: 'pluck', note: [1, 3, 5][i], pan: -0.4 + i * 0.4, vel: 0.55 })),
        { beat: A, play: 'clap', vel: 0.5 },
        ...(wide ? [{ beat: A + 0.5, play: 'pluck', note: 5, vel: 0.45 }] : []), // the 'Now live' pill, wide only
        ...[...AMOUNT].map((_, i) => ({ beat: A + TYPE + i * STEP, play: 'hat', vel: 0.35, pan: 0.2 })),
        { beat: A + PRESS, play: 'stab', note: 4, vel: 0.6 },
        ...PEOPLE.map((_, i) => ({ beat: A + ROW(i), play: 'pluck', note: [5, 6, 8][i], pan: -0.4 + i * 0.4, vel: 0.6 })),
        { beat: A + PRESS + 2, play: 'bell', note: 8, vel: 0.5 },
        { beat: E - 2, play: 'riser', len: 2, vel: 0.35 },
        { beat: E, play: 'kick', vel: 0.8 },
        { beat: E, play: 'stab', note: 1, vel: 0.6 },
        { beat: E + 0.5, play: 'pluck', note: 8, vel: 0.5 },   // the name lands
        { beat: E + 1.5, play: 'stab', note: 5, vel: 0.45 },   // the button
        { beat: E + 2, play: 'bell', note: 1, vel: 0.45 },     // the address
      ],
    },
  });
};
