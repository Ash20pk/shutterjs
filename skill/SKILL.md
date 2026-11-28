---
name: shutterjs
description: Make a launch video from a prompt with shutterjs. Given a brief ("a 15 second launch video for my app", "announce our new feature", "a product demo for the landing page"), pitch a few angles, then build the one that is picked as a JavaScript scene (the product's interface rebuilt on a canvas, kinetic type, a pointer, sound) and render it to mp4 or GIF in vertical, wide and square, with real motion blur and no browser. Use when asked to make, direct, render or edit a launch video, product video, feature announcement, demo, promo, teaser, reel, short, explainer, animated chart or motion graphic from code, or when a project already has shutterjs scenes.
---

# shutterjs

You are the director and the editor. The user gives a brief; you pitch angles, they pick, you build the clip as one
JavaScript file and render it. You cannot watch a video, so you check it with a contact sheet and a pacing check.
Never hand back a clip you have not checked.

Reference pages, next to this file. Read the one you need before using that part of the library:

- `launch.md`: **read first for any launch, product or feature video**: structures by length, hooks, the three
  formats from one file, the look (`brand`, `backdrop`), headline, callout and end card
- `moves.md`: entrances, kinetic type, carries, the pointer, hand-drawn marks, camera, shot transitions
- `ui.md`: rebuilding an interface (layout, buttons, fields, phone and window frames) and using screenshots
- `sound.md`: effects, voice-over, subtitles, music

## Setup

Node 20.6+ and `ffmpeg` on PATH. In the project: `npm install shutterjs`.

## 1. Pitch before you build

Unless the user handed you an exact script or storyboard, do not write code first. Reply with **three angles**
that differ in idea, not in colour. For each one:

- **Name** and one line on the idea.
- **First second**: exactly what is on screen and moving at frame 1. This is the hook; it decides whether anyone watches.
- **How it unfolds**: three or four beats, each a thing that happens, with rough times.
- **Last frame**, and the one line a viewer would repeat to someone else.

Then say which you would make and why, and stop for their pick. Ask at most one question, and only if the answer
changes the angles (who is it for, where will it play). If nobody can answer (a headless run), choose the strongest
yourself, say which and why in one line, and carry on.

Angles worth reaching for, pick what fits the brief:

- **Show the thing working**: the product's own interface, one action, its result. Rebuilt with `ui`, driven by a pointer.
- **The number**: one figure that changes, big, counted up, with the cause shown next to it.
- **Before / after**: the slow way, then the same job done the new way, same framing so the difference is the only change.
- **One object, followed**: a request, a coin, a file. It travels through the system and the camera stays with it.
- **The claim, then proof**: a bold line of type, then the evidence that earns it.

A good hook shows a result or a problem in motion. A logo, a greeting or an empty frame is not a hook.

## 2. Beat sheet

When an angle is picked, write the beats as a table before the code: start time, what the viewer sees, what moves,
what sound lands. Hold to these:

- Something starts or changes at least every second. No frame holds still while the clip still has something to say.
- Each beat is caused by the one before it: a press makes the number change, the number arriving makes the camera
  move. Things that just appear on a timer read as a slideshow.
- One thing at a time is the subject. Everything else is quiet or gone.
- Carry rather than replace: move the camera, slide the next shot in, or carry an element across. Use a hard cut
  only when the idea changes.
- 10 to 20 seconds unless asked otherwise. Vertical 1080x1920 for reels and shorts, 1920x1080 for the web.

## 3. Build

One file, times as named constants at the top, shots as functions, the soundtrack reading the same constants.

```js
// scene.js
import { scene, timeline, kinetic, enter, pose } from 'shutterjs';

const W = 1080, H = 1920;

function hook(ctx, t) {                 // t = seconds since this shot began
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 120px sans-serif';
  kinetic(ctx, 'Ship it today', W / 2, 900, t, { at: -0.2 });   // negative: already arriving on frame 0
}
function proof(ctx, t) { /* ... */ }

const tl = timeline([
  { name: 'hook', dur: 2.5, draw: hook },
  { name: 'proof', dur: 5, draw: proof, transition: 'push-up' },
], { width: W, height: H });

export default scene({
  width: W, height: H, fps: 30, background: '#0d0f14',
  duration: tl.duration, cuts: tl.cuts, draw: tl.draw, motion: tl.motion,
  sound: { events: [{ at: tl.start('proof') - 0.1, sound: 'whoosh' }] },
});
```

A scene without `timeline` is just `scene({ width, height, duration, draw(ctx, t, info) {...} })`. `ctx` is a
standard CanvasRenderingContext2D. The file always loads as an ES module.

### The one rule

`draw` must depend only on `t`. Frames render out of order on several processes and each frame is drawn at several
instants for motion blur.

- No counters or accumulating state, no `Date.now()`, no `Math.random()`. Use `hash(i, 7)` for randomness.
- Every position, size, opacity and colour is computed from `t`.
- Anything that changes in steps (digits counting, text being typed, a label swapping) must use the frame's time, not
  the sample's, or blur shows two values at once: `tf` in a timeline shot (4th argument), or `frameTime(info)`.

### Core helpers (all imported from 'shutterjs')

| | |
|---|---|
| `progress(t, start, end)` | 0 before start, 1 after end, linear between |
| `ease.outCubic(u)` etc. | `linear`, `in/out/inOutQuad`, `in/out/inOutCubic`, `outExpo`, `inOutExpo`, `outBack` |
| `keys([[time, value, ease?], ...], t)` | keyframes; holds before the first and after the last |
| `spring(t, { stiffness, damping })`, `springAt(t, start, opts)` | 0 to 1; defaults 170 / 26, damping 12 to 16 bounces |
| `lerp`, `clamp`, `hash(...seeds)` | |
| `camera(ctx, { x, y, zoom, rotate }, W, H)` | world point (x, y) at the centre of the frame; inside save/restore |
| `loadImage(path)` | in `setup()`; then `ctx.drawImage` or `ui.cover` |

### Scene options

- `cuts: [2.2, 5]`: hard cuts. Blur never mixes the two sides. `timeline` fills this in for you.
- `motion(t0, t1)`: how far (scene units) the fastest thing moves between two times. Makes still frames cheap and
  fast moves smooth. `Math.max(tl.motion(t0, t1), yourOwnTravel)`.
- `setup()`: once per worker; load images here into module variables.
- `fonts: { Inter: './fonts/Inter-Bold.ttf' }`: ship font files when the look matters; system fonts differ by machine.
- `sound: { events, voice, music }`: see `sound.md`.

## 4. Check, every time you change something

```bash
npx shutter check scene.js                     # pacing: dead stretches, pops, slideshow, where the hits are
npx shutter sheet scene.js --out sheet.png     # 12 frames across the clip; open the image and look
npx shutter still scene.js --at 2.4 --out f.png   # one full-size frame, for a detail or the middle of a fast move
```

`check` exits non-zero on errors. Fix every ERROR and every WARN you cannot justify, then look at the sheet for what
a program cannot judge: is the subject obvious in each frame, is text inside the frame and readable, does anything
overlap, does each frame differ from the one before for a reason. `--count 24` or `--at 1.9,2.0,2.1` for a closer look.

`check` also prints `hits`, the times where the picture changes most. Each one wants a sound.

## 5. Render and report

```bash
npx shutter render scene.js --out out.mp4 --json                          # draft, a few seconds
npx shutter render scene.js --out out.mp4 --scale 2 --resize 1080x1920    # supersampled final, about 4x slower
```

Tell the user where the file is, how long it is, what you checked, and anything you could not verify. You cannot
hear the soundtrack: say so, and say what is on it.

## Things that go wrong

- **The result happens while the pointer is somewhere else.** The pointer must be on the control at the moment it
  changes: give the stop the same `at` as the reaction and keep it there until the reaction has started.
- **Text off screen.** `fitFont(ctx, text, maxWidth, size)` or `kinetic(..., { maxWidth })`. On vertical video keep
  text inside x 80 to 1000 and y 250 to 1500: phone UI covers the top and bottom.
- **State leaking between elements.** Wrap each element in `ctx.save()` / `ctx.restore()`; `pose()` does it for you.
- **A ghost digit over a number.** It used `t` instead of the frame's time. See the one rule.
- **A move looks like a jump.** Too fast for its distance, or it crosses an undeclared cut. `still` the middle frame.
- **Reads as a slideshow.** Entrances all at once then nothing: stagger them, keep a slow camera drift
  (`zoom: 1 + 0.01 * t`), bring the next thing in before the last one has finished.
- **Slow render.** Add `motion()`, or cache a static background into an offscreen canvas in `setup()`.

## Licence

shutterjs is free for companies under 100 people and under 1M USD revenue (PolyForm Small Business). Larger
companies need a commercial licence: see COMMERCIAL.md in the package. Mention it if the user is clearly one.
