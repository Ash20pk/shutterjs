// A 12 second vertical launch clip for a made-up habit tracker, written on a 120 bpm grid in E minor:
//   npx shutter render examples/streak.js --out streak.mp4
// Six bars. Bar 1: the hook, seven days filling one per eighth, each one a note climbing the scale. Bars 2 to 4: the
// app; the groove drops in with it, a tap on the beat ticks off today, the streak turns 7, the week's chart grows on
// the eighths, then the groove rests under a riser. Bars 5 and 6: the end card lands on the downbeat.
import {
  scene, timeline, grid, brand, backdrop, glow, headline, endCard,
  enter, pose, pulse, pointer, drawPointer, ripple, counter, tickOn, progress, ease, ui, layout,
} from 'shutterjs';

const W = 1080;
const H = 1920;
const TEMPO = 120;
const g = grid(TEMPO);
const b = n => g.beat(n); // beats to seconds

const look = brand({ accent: '#ff7a45' });
const app = brand({ accent: '#ff7a45', mode: 'dark' }).theme;
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const HABITS = ['Run 5 km', 'Read 20 pages', 'Drink water'];
const WEEK = [0.55, 0.8, 0.65, 0.9, 0.7, 0.95, 1];

// every moment as a beat; the picture and the score both read these
const DAY = i => 0.5 + i * 0.5; // hook: a day fills every eighth
const APP = 4; // bar 2: the app arrives, the groove drops in
const ROW = i => 0.5 + i * 0.5; // (in the app shot) habits land
const TAP = 4; // the pointer ticks off 'Read' on beat 1 of bar 3
const STREAK = 5; // the streak turns 7
const BARS = i => 6 + i * 0.5; // the week's chart grows on the eighths
const PUSH = [6, 7.5];
const END = 16; // bar 5: the end card

// the phone, designed once at 660 x 1240
const PW = 660;
const PH = 1240;
const SCREEN = { x: 23, y: 23, w: PW - 46, h: PH - 46 };
const R = layout({
  pad: [40, 34], gap: 22, children: [
    { h: 60 },
    { id: 'head', h: 70 },
    { id: 'streak', h: 150 },
    ...HABITS.map((_, i) => ({ id: `h${i}`, h: 112 })),
    { id: 'chart', grow: 1 },
  ],
}, SCREEN);
const k = 1.04;
const P = { x: W / 2 - (PW * k) / 2, y: H / 2 - (PH * k) / 2 + 40 };
const world = r => ({ x: P.x + r.x * k, y: P.y + r.y * k, w: r.w * k, h: r.h * k });
const check = i => {
  const r = world(R[`h${i}`]);
  return { x: r.x + r.w - 62 * k, y: r.y + r.h / 2 };
};

function hook(ctx, t) {
  headline(ctx, 'Seven days.\nNot one missed.', t, look, { box: { x: 80, y: 420, w: 920, h: 420 }, at: -0.25, gap: b(0.25), accent: ['Seven'], size: 132 });
  DAYS.forEach((d, i) => {
    const x = W / 2 + (i - 3) * 128;
    const y = 1130;
    const at = b(DAY(i));
    pose(ctx, enter.pop({ at: at - 0.18 })(t), x, y, () => {
      const on = ease.outCubic(progress(t, at, at + 0.12));
      ctx.beginPath();
      ctx.arc(x, y, 52 * (1 + 0.12 * pulse(t, at, 0.25)), 0, Math.PI * 2);
      ctx.fillStyle = on > 0.5 ? look.accent : 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.font = look.type(800, 40);
      ctx.fillStyle = on > 0.5 ? '#1a0d07' : look.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d, x, y + 2);
    });
  });
}

function screen(ctx, t, tf) {
  const s = ui.phone(ctx, { x: 0, y: 0, w: PW, h: PH }, { screen: app.bg });
  ui.clip(ctx, s, 70, () => {
    ui.label(ctx, R.head, 'Today', { size: 54, weight: 800, theme: app });
    // the streak card: the number turns over on its beat
    const sr = R.streak;
    const hit = pulse(t, b(STREAK), 0.35);
    ui.panel(ctx, sr, { theme: app, fill: tf >= b(STREAK) ? look.accent : app.surface, stroke: 'none' });
    pose(ctx, { x: 0, y: 0, rotate: 0, alpha: 1, scale: 1 + 0.06 * hit }, sr.x + 110, sr.y + sr.h / 2, () => {
      ui.label(ctx, { x: sr.x + 36, y: sr.y, w: 200, h: sr.h }, String(Math.round(counter(tf, b(STREAK), 0.01, 6, 7))), { size: 96, weight: 800, theme: app, color: tf >= b(STREAK) ? '#1a0d07' : app.text });
    });
    ui.label(ctx, { x: sr.x + 160, y: sr.y, w: 380, h: sr.h }, 'day streak', { size: 40, weight: 600, theme: app, color: tf >= b(STREAK) ? '#1a0d07' : app.muted });

    HABITS.forEach((h, i) => {
      const r = R[`h${i}`];
      pose(ctx, enter.rise({ at: b(ROW(i)) - 0.15, distance: 60 })(t), r.x + r.w / 2, r.y + r.h / 2, () => {
        ui.panel(ctx, r, { theme: app, stroke: 'none' });
        ui.label(ctx, { x: r.x + 32, y: r.y, w: 400, h: r.h }, h, { size: 38, weight: 600, theme: app });
        const done = i !== 1 || tf >= b(TAP);
        const cx = r.x + r.w - 62;
        const cy = r.y + r.h / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 30 * (1 + (i === 1 ? 0.15 * pulse(t, b(TAP), 0.3) : 0)), 0, Math.PI * 2);
        ctx.fillStyle = done ? app.good : 'transparent';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = done ? app.good : app.line;
        ctx.stroke();
        ctx.strokeStyle = '#0b1a12';
        ctx.lineWidth = 6;
        tickOn(ctx, cx, cy, 30, i === 1 ? progress(t, b(TAP), b(TAP) + 0.15) : 1);
      });
    });

    // the week: seven bars, one per eighth
    const c = R.chart;
    ui.panel(ctx, c, { theme: app, stroke: 'none' });
    ui.label(ctx, { x: c.x + 32, y: c.y + 18, w: 400, h: 50 }, 'This week', { size: 32, weight: 600, theme: app, color: app.muted });
    const bw = (c.w - 64 - 6 * 18) / 7;
    WEEK.forEach((v, i) => {
      const u = ease.outBack(progress(t, b(BARS(i)), b(BARS(i)) + 0.22));
      const bh = (c.h - 130) * v * Math.max(0, u);
      const x = c.x + 32 + i * (bw + 18);
      ctx.fillStyle = i === 6 ? look.accent : 'rgba(255,122,69,0.45)';
      ctx.beginPath();
      ctx.roundRect(x, c.y + c.h - 30 - bh, bw, Math.max(0, bh), 10);
      ctx.fill();
    });
  });
}

const PRESS = check(1);
const STOPS = [
  { at: b(1.5), x: W * 0.9, y: H * 0.9 },
  { at: b(TAP), x: PRESS.x, y: PRESS.y, press: true },
  { at: b(TAP + 1.5), x: W * 0.95, y: H * 0.95 },
];

function product(ctx, t, info, tf) {
  // push in on the habits and the chart, framed inside the safe area
  const top = world(R.h0).y;
  const chart = world(R.chart);
  const u = ease.inOutCubic(progress(t, b(PUSH[0]), b(PUSH[1])));
  const pivot = { x: W / 2, y: (top + chart.y + chart.h) / 2 };
  const z = (1 + 0.2 * u) * (1 + 0.004 * t);
  ctx.save();
  ctx.translate(pivot.x, pivot.y + (1010 - pivot.y) * u);
  ctx.scale(z, z);
  ctx.translate(-pivot.x, -pivot.y);
  pose(ctx, enter.rise({ at: -0.1, distance: 240 })(t), W / 2, H / 2, () => {
    glow(ctx, W / 2, P.y + (PH * k) / 2, PH * k * 0.7, look.accent, 0.2);
    ctx.save();
    ctx.translate(P.x, P.y);
    ctx.scale(k, k);
    screen(ctx, t, tf);
    ctx.restore();
  });
  ripple(ctx, PRESS.x, PRESS.y, t, b(TAP), { radius: 120, color: '#ffffff' });
  drawPointer(ctx, pointer(STOPS, t), { size: 74 });
  ctx.restore();
}

const end = (ctx, t) => endCard(ctx, t, look, { width: W, height: H, name: 'Streak', tagline: 'Habits that stick', cta: 'Start your streak', url: 'streak.example', at: b(0.5), step: b(0.5) });

const tl = timeline([
  { name: 'hook', beats: APP, draw: hook },
  { name: 'app', beats: END - APP, draw: product, transition: 'push-up' },
  { name: 'end', beats: 8, draw: end, transition: 'zoom' },
], { width: W, height: H, tempo: TEMPO });

export default scene({
  width: W,
  height: H,
  fps: 30,
  tempo: TEMPO,
  background: look.bg,
  duration: tl.duration,
  cuts: tl.cuts,
  draw(ctx, t, info) {
    backdrop(ctx, t, look, { width: W, height: H });
    tl.draw(ctx, t, info);
  },
  sound: {
    key: 'Em',
    groove: { style: 'four', from: APP, to: END + 7, rest: [[END - 2, END]], gain: 0.42 },
    hits: [
      { beat: 0, play: 'stab', note: 1, vel: 0.5 },
      // the hook's seven days climb the scale, left to right
      ...DAYS.map((_, i) => ({ beat: DAY(i), play: 'pluck', note: i + 1, pan: -0.6 + i * 0.2, vel: 0.55 })),
      { beat: APP, play: 'clap', vel: 0.55 },
      ...HABITS.map((_, i) => ({ beat: APP + ROW(i), play: 'hat', vel: 0.45, pan: 0.3 })),
      { beat: APP + TAP, play: 'stab', note: 4, vel: 0.6 },
      { beat: APP + STREAK, play: 'bell', note: 8, vel: 0.55 },
      // the chart: an arpeggio up the minor chord, one note per bar of the chart
      ...WEEK.map((_, i) => ({ beat: APP + BARS(i), play: 'pluck', note: [1, 3, 5, 8, 10, 12, 15][i], vel: 0.45, pan: -0.5 + i * 0.16 })),
      { beat: END - 2, play: 'riser', len: 2, vel: 0.35 },
      { beat: END, play: 'kick', vel: 0.85 },
      { beat: END, play: 'stab', note: 1, vel: 0.6 },
      { beat: END + 0.5, play: 'pluck', note: 8, vel: 0.5 },
      { beat: END + 1.5, play: 'stab', note: 6, vel: 0.45 },
      { beat: END + 2, play: 'bell', note: 5, vel: 0.45 },
      { beat: END + 7, play: 'bell', note: 1, octave: -1, vel: 0.4 },
    ],
  },
});
