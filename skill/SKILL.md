---
name: shutterjs
description: Make a video from code with shutterjs. A scene is a JavaScript function that draws on a canvas at time t; shutterjs renders it to an mp4 with real motion blur, no browser. Use when asked to make, render or edit a video, reel, short, animation, motion graphic, animated chart, title card, explainer clip or GIF-style loop from code, or when a project already has shutterjs scenes.
---

# shutterjs

You write one file that draws the video on a canvas as a function of time. shutterjs renders it to an mp4.
You cannot watch the video, so you check your work on still frames. Do not hand back a video you have not looked at.

## Setup

Needs Node 20.6+ and `ffmpeg` on PATH (`ffmpeg -version`). In the project:

```bash
npm install shutterjs
```

## The loop

1. Write the scene file.
2. `npx shutter sheet scene.js --out sheet.png` and open `sheet.png`. It is 12 frames from across the clip with
   their times. Fix what is wrong: text off the edge, things overlapping, an empty stretch, the wrong order.
3. `npx shutter still scene.js --at 2.4 --out f.png` for a full-size look at any moment you are unsure about,
   especially the middle of a fast move.
4. `npx shutter render scene.js --out out.mp4 --json` when the sheet reads right. The JSON has the frame count,
   size and seconds it took.

Repeat 2 and 3 after every change. A sheet takes a second or two; a wrong video costs the user a watch.

## A scene

```js
// scene.js
import { scene, springAt, keys, ease, progress } from 'shutterjs';

const W = 1080, H = 1920;                       // vertical. 1920x1080 for landscape, 1080x1080 for square

export default scene({
  width: W,
  height: H,
  duration: 6,                                  // seconds
  fps: 30,
  background: '#0b0f17',
  draw(ctx, t) {
    // ctx is a standard CanvasRenderingContext2D. t is seconds from the start.
    const s = springAt(t, 0.4, { stiffness: 200, damping: 16 });   // 0 -> 1, starting at 0.4s, slight overshoot
    ctx.globalAlpha = progress(t, 0.4, 0.7);                       // fade in over 0.3s
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 120px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('hello', W / 2, H / 2 + (1 - s) * 200);
    ctx.globalAlpha = 1;
  },
});
```

The file is always loaded as an ES module: use `import` / `export`, whatever `package.json` says.

## The one rule

`draw(ctx, t)` must depend only on `t`. Frames are rendered out of order on several processes, and each frame is
drawn at several instants for motion blur. So:

- No counters, no `let x = 0; x += speed` outside or inside draw, no `Date.now()`, no `Math.random()`.
- Every position, size, opacity and colour is computed from `t`: `x = keys([[1, 0], [2, 500]], t)`.
- For randomness use `hash(i, 7)`: the same seeds always give the same number in [0, 1).
- Simulations (particles, physics) need a closed form in `t`, or a table built once in `setup()`.

## Helpers (all imported from 'shutterjs')

| | |
|---|---|
| `progress(t, start, end)` | 0 before start, 1 after end, linear between. The base of every timed fade or wipe. |
| `ease.outCubic(u)` etc. | `linear`, `in/out/inOutQuad`, `in/out/inOutCubic`, `outExpo`, `inOutExpo`, `outBack`. Wrap `progress`. |
| `keys([[time, value, ease?], ...], t)` | Keyframes. The ease on a key shapes the move arriving at it. Holds before the first and after the last. |
| `spring(t, { stiffness, damping })` | 0 to 1 from t = 0. Defaults 170 / 26 (no bounce). Damping 12 to 16 bounces. |
| `springAt(t, start, opts)` | The same, starting at `start` seconds. |
| `lerp(a, b, u)`, `clamp(x, lo, hi)` | |
| `hash(...seeds)` | Deterministic random in [0, 1). |
| `camera(ctx, { x, y, zoom, rotate }, W, H)` | Puts world point (x, y) at the centre of the frame. Call inside `ctx.save()` / `ctx.restore()`. |
| `mixCamera(a, b, u)` | Blend two camera states for a move. |
| `loadImage(path)` | Use in `setup()`, draw with `ctx.drawImage`. |

## Scene options

- `cuts: [2.2, 5]`: times of hard cuts. Blur never mixes the two sides. Declare every cut, or the frame at the
  cut is a double exposure of both shots.
- `motion(t0, t1)`: return how far (in scene units) the fastest thing on screen moves between `t0` and `t1`.
  Optional. With it, still frames cost 2 draws and fast ones get up to 32, so the render is faster and whips
  are smoother. Compute it from the same functions that place things: `Math.abs(x(t1) - x(t0))`.
- `setup()`: runs once per worker before any frame. Load images here and keep them in module variables.
- `fonts: { Inter: './fonts/Inter-Bold.ttf' }`: font files by family name. Without this only system fonts
  work, and they differ between machines, so ship a font file when the look matters.

## Structure for more than one shot

```js
const SHOTS = [
  { from: 0, to: 2.5, draw: intro },
  { from: 2.5, to: 6, draw: chart },
];
export default scene({
  width: W, height: H, duration: 6,
  cuts: SHOTS.slice(1).map(s => s.from),
  draw(ctx, t) {
    const s = SHOTS.find(s => t < s.to) ?? SHOTS[SHOTS.length - 1];
    s.draw(ctx, t - s.from, t);     // each shot gets its own local time
  },
});
```

Keep times in named constants at the top so retiming is one edit.

## Things that go wrong

- **A counting number has a ghost digit over it.** Blur averages several instants, and the text changed between
  them. Anything that switches in steps (digits, labels, a swapped icon) should use the frame's own time, not the
  sample's: `draw(ctx, t, info) { const tf = info.frame / info.fps; ... }` and compute the text from `tf`.

- **Text off screen or clipped.** Measure with `ctx.measureText(s).width` and shrink or wrap. On vertical video keep
  text inside x 80 to 1000 and y 250 to 1500: phone UI covers the top and bottom.
- **Canvas state leaking between elements.** Wrap each element in `ctx.save()` / `ctx.restore()`, and reset
  `globalAlpha` after a fade.
- **Nothing happens for a second.** Viewers leave. Something should start or change at least every second or so.
- **Everything appears at once.** Stagger: `springAt(t, start + i * 0.08)`.
- **A move looks like a jump.** It is too fast for its distance or it crosses an undeclared cut. Check the middle
  frame with `still`.
- **Slow render.** Add `motion()`, or draw less per frame (cache a static background into an offscreen
  `new Canvas(w, h)` from 'skia-canvas' in `setup()` and `drawImage` it).

## Output

```bash
npx shutter render scene.js --out out.mp4                              # 1080p draft, motion blur on
npx shutter render scene.js --out out.mp4 --scale 2 --resize 1080x1920 # supersampled final (about 4x slower)
npx shutter render scene.js --out out.mp4 --audio mix.wav              # with a soundtrack
npx shutter render scene.js --out part.mp4 --from 60 --to 150          # only frames 60 to 149
```

`--shutter 0` turns blur off, `--fps 60` overrides the scene. From code: `import { render, still, sheet } from 'shutterjs'`.

Tell the user where the file is, how long it is, and what you checked on the sheet.

## Licence

shutterjs is free for companies under 100 people and under 1M USD revenue (PolyForm Small Business). Larger
companies need a commercial licence: see COMMERCIAL.md in the package. Mention this if the user is clearly one.
