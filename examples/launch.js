// A 10 second launch video for a made-up app, in three shapes from one file:
//   npx shutter render examples/launch.js --out launch.mp4 --format all     (tall, wide and square)
// The hook is kinetic type, the product is a rebuilt phone UI, a pointer's press causes everything that follows,
// the camera pushes in on the result, and the end card says where to go. Sounds sit on the same times as the pictures.
import {
  scene, timeline, brand, backdrop, glow, headline, endCard, pill,
  enter, pose, pulse, pointer, drawPointer, ripple, shake, counter, typed, tickOn, progress, ease, springAt,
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

// times inside the app shot; pictures and sounds both read these
const TYPE = 0.55; // typing starts
const PRESS = 2.2; // the pointer presses Split
const PUSH = [3.0, 3.9]; // the push in on the result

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
    { at: 1.2, x: pick({ tall: W * 0.86, wide: W * 0.94, square: W * 0.9 }), y: H * 0.88 },
    { at: PRESS, ...BTN, press: true },
  ];
  const push = t => ease.inOutCubic(progress(t, PUSH[0], PUSH[1]));

  function hook(ctx, t) {
    const box = { x: safe.x, y: safe.y + safe.h * pick({ tall: 0.24, wide: 0.16, square: 0.18 }), w: safe.w, h: safe.h * 0.34 };
    const h = headline(ctx, 'Splitting the bill\ntakes one tap.', t, look, { box, at: -0.25, gap: 0.09, accent: ['one'], size: pick({ tall: 128, wide: 150, square: 118 }) });
    const y = h.rect.y + h.rect.h + pick({ tall: 110, wide: 90, square: 80 });
    PEOPLE.forEach((p, i) => {
      const r = { x: W / 2 - 200 + i * 140, y, w: 120, h: 120 };
      pose(ctx, enter.pop({ at: 1.3 + i * 0.1 })(t), r.x + 60, r.y + 60, () => ui.avatar(ctx, r, p.initials, { fill: p.fill, theme: app }));
    });
  }

  function phoneScreen(ctx, t, tf) {
    const screen = ui.phone(ctx, { x: 0, y: 0, w: PW, h: PH }, { screen: app.bg });
    ui.clip(ctx, screen, 70, () => {
      ui.label(ctx, R.title, 'Dinner', { size: 52, weight: 700, theme: app });
      const value = typed(AMOUNT, tf, TYPE, 8);
      ui.field(ctx, R.field, value && '$ ' + value, { placeholder: 'Amount', focus: progress(t, TYPE - 0.2, TYPE), caret: tf < PRESS ? tf : undefined, size: 44, theme: app });
      PEOPLE.forEach((p, i) => {
        const r = R[`p${i}`];
        const at = PRESS + 0.08 + i * 0.12;
        pose(ctx, { x: 0, y: 0, rotate: 0, alpha: 1, scale: 1 + 0.035 * pulse(t, at, 0.3) }, r.x + r.w / 2, r.y + r.h / 2, () => {
          ui.panel(ctx, r, { theme: app, stroke: 'none' });
          ui.avatar(ctx, { x: r.x + 20, y: r.y + 19, w: 80, h: 80 }, p.initials, { fill: p.fill, theme: app });
          ui.label(ctx, { x: r.x + 124, y: r.y, w: 220, h: r.h }, p.name, { size: 38, weight: 600, theme: app });
          ui.label(ctx, { x: r.x + r.w - 290, y: r.y, w: 200, h: r.h }, '$' + counter(tf, at, 0.7, 0, 28).toFixed(2),
            { size: 40, weight: 700, align: 'right', color: tf < at ? app.muted : app.text, theme: app });
          ctx.strokeStyle = app.good;
          ctx.lineWidth = 7;
          tickOn(ctx, r.x + r.w - 50, r.y + r.h / 2, 40, progress(t, at + 0.6, at + 0.85));
        });
      });
      ui.button(ctx, R.split, 'Split 3 ways', { pressed: pulse(t, PRESS - 0.04, 0.26), size: 42, theme: app });
    });
  }

  function product(ctx, t, info, tf) {
    if (wide) {
      // the wide frame has room to say what is happening, next to the phone
      pose(ctx, enter.pop({ at: 0.25 })(t), safe.x + 110, H * 0.3, () => pill(ctx, 'Now live', safe.x + 110, H * 0.3, look, { size: 40 }));
      headline(ctx, 'Type the total.\nTap once.', t, look, { box: { x: safe.x, y: H * 0.36, w: W * 0.44, h: 300 }, align: 'left', at: 0.4, size: 112 });
    }
    const u = push(t);
    const z = (1 + (ZOOM - 1) * u) * (1 + 0.006 * t);
    const sh = shake(t, PRESS, { amp: 7, dur: 0.25 });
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
    ripple(ctx, BTN.x, BTN.y, t, PRESS, { radius: 150 * k, color: '#ffffff' });
    drawPointer(ctx, pointer(STOPS, t), { size: 76 });
    ctx.restore();
  }

  const end = (ctx, t) => endCard(ctx, t, look, { width: W, height: H, name: NAME, tagline: 'Split it in one tap', cta: 'Get Tally free', url: 'tally.app' });

  const tl = timeline([
    { name: 'hook', dur: 2.5, draw: hook },
    { name: 'app', dur: 5.0, draw: product, transition: wide ? 'push-left' : 'push-up', transitionDur: 0.55 },
    { name: 'end', dur: 2.5, draw: end, transition: 'zoom', transitionDur: 0.5 },
  ], { width: W, height: H });
  const A = tl.start('app');
  const E = tl.start('end');

  return scene({
    width: W,
    height: H,
    duration: tl.duration,
    fps: 30,
    background: look.bg,
    cuts: tl.cuts,
    draw(ctx, t, info) {
      backdrop(ctx, t, look, { width: W, height: H }); // one background under every shot: transitions move the content, not the room
      tl.draw(ctx, t, info);
    },
    motion(t0, t1) {
      const p0 = pointer(STOPS, t0 - A);
      const p1 = pointer(STOPS, t1 - A);
      const rise = 260 * Math.abs(springAt(t1, A - 0.1, { stiffness: 220, damping: 20 }) - springAt(t0, A - 0.1, { stiffness: 220, damping: 20 }));
      const zoom = Math.abs(push(t1 - A) - push(t0 - A)) * (ZOOM - 1) * H * 0.6;
      return Math.max(tl.motion(t0, t1), Math.hypot(p1.x - p0.x, p1.y - p0.y), rise, zoom, 6);
    },
    sound: {
      events: [
        { at: 0.0, sound: 'pop', gain: 0.35 },
        { at: 0.75, sound: 'pop', gain: 0.4, pitch: 1.2 },
        ...PEOPLE.map((_, i) => ({ at: 1.3 + i * 0.1, sound: 'blip', gain: 0.3, pitch: 1 + i * 0.12, pan: -0.3 + i * 0.3 })),
        { at: A - 0.12, sound: 'whoosh', gain: 0.5, dur: 0.6 },
        ...[...AMOUNT].map((_, i) => ({ at: A + TYPE + i / 8, sound: 'key', gain: 0.4 })),
        { at: A + PRESS - 0.03, sound: 'click', gain: 0.7 },
        { at: A + PRESS, sound: 'thud', gain: 0.45 },
        ...PEOPLE.map((_, i) => ({ at: A + PRESS + 0.08 + i * 0.12, sound: 'pop', gain: 0.45, pitch: 1 + i * 0.15 })),
        { at: A + PRESS + 0.95, sound: 'chime', gain: 0.4 },
        { at: A + PUSH[0], sound: 'swell', gain: 0.25, dur: PUSH[1] - PUSH[0] },
        { at: E - 0.1, sound: 'whoosh', gain: 0.55, dur: 0.55 },
        { at: E + 0.25, sound: 'thud', gain: 0.6 },
        { at: E + 0.95, sound: 'pop', gain: 0.45 },
      ],
    },
  });
};
