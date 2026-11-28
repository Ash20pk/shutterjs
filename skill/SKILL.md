---
name: shutterjs
description: Make a launch video from a prompt with shutterjs. Given a brief ("a 15 second launch video for my app", "announce our new feature", "a product demo for the landing page"), pitch a few angles, then build the one that is picked as a JavaScript scene written to a tempo (the product's interface rebuilt on a canvas, reveal type, a pointer, a synthesised score on the same beat grid) and render it to mp4 or GIF in vertical, wide and square, with camera-style motion blur and no browser. Use when asked to make, direct, render or edit a launch video, product video, feature announcement, demo, promo, teaser, reel, short, explainer, animated chart or motion graphic from code, or when a project already has shutterjs scenes.
---

# shutterjs

You are the director and the composer. The user gives a brief; you pitch angles, they pick, you set a tempo, lay the
clip out in bars and build it as one JavaScript file whose pictures and score share that grid. You cannot watch or
hear a video, so you check it with a contact sheet and a sync check.
Never hand back a clip you have not checked.

Reference pages, next to this file. Read the one you need before using that part of the library:

- `launch.md`: **read first for any launch, product or feature video**: structures by length, hooks, the three
  formats from one file, the look (`brand`, `backdrop`), headline, callout and end card
- `animation.md`: in and out animations, text that arrives word by word, morphs, the pointer, hand-drawn marks, camera, shot transitions
- `ui.md`: rebuilding an interface (layout, buttons, fields, phone and window frames) and using screenshots
- `score.md`: tempo, key, groove, instrument hits, voice-over, subtitles, music

## Setup

Node 20.6+ and `ffmpeg` on PATH. In the project: `npm install shutterjs`.

## 1. Pitch before you build

Unless the user handed you an exact script or storyboard, do not write code first. Reply with **three angles**
that differ in idea, not in colour. For each one:

- **Name** and one line on the idea.
- **First second**: exactly what is on screen and moving at frame 1. This is the hook; it decides whether anyone watches.
- **How it unfolds**: three or four moments, each a thing that happens, with rough times.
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

## 2. Bar chart

When an angle is picked, choose a tempo (see `score.md`: 100 to 112 bpm for most launches, 96 or 120 for round
numbers) and write the clip as a table of bars before any code: bar and beat, what the viewer sees, what the score
does. Hold to these:

- **Shots are whole bars or half bars.** A 10 to 15 second clip is 4 to 6 bars. The hook is one bar, the end card one.
- **Events sit on the grid.** Presses, arrivals, a number landing: on a beat or an eighth. Typing runs in sixteenths.
  The picture and the music then hit together without you nudging times.
- **Energy follows the arrangement.** Bare hook; the groove enters with the product; a rest and a riser before the
  reveal; the reveal on a downbeat. Plan the picture's biggest moment for the bar the music opens up.
- **One subject per bar.** If two things fight for attention, give the second its own bar.
- Vertical 1080x1920 for reels and shorts, 1920x1080 for the web.

## 3. Build

One file: the tempo and the beat of every event as named constants at the top, shots as functions, the score
reading the same constants.

```js
// scene.js
import { scene, timeline, grid, reveal } from 'shutterjs';

const W = 1080, H = 1920;
const TEMPO = 104;
const g = grid(TEMPO);                  // g.beat(n) is seconds; one name for every time in the file

function hook(ctx, t) {                 // t = seconds since this shot began
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 120px sans-serif';
  reveal(ctx, 'Ship it today', W / 2, 900, t, { at: -0.2, gap: g.beat(0.25) });   // a word per sixteenth
}
function proof(ctx, t) { /* ... */ }

const tl = timeline([
  { name: 'hook', beats: 4, draw: hook },
  { name: 'proof', beats: 8, draw: proof, transition: 'push-up' },
], { width: W, height: H, tempo: TEMPO });

export default scene({
  width: W, height: H, fps: 30, background: '#0d0f14', tempo: TEMPO,
  duration: tl.duration, cuts: tl.cuts, draw: tl.draw,
  sound: {
    key: 'D',
    groove: { style: 'pulse', from: 4 },          // enters with the proof shot
    hits: [{ beat: 0, play: 'stab' }, { beat: 4, play: 'clap' }],
  },
});
```

A scene without `timeline` is just `scene({ width, height, duration, draw(ctx, t, info) {...} })`. `ctx` is a
standard CanvasRenderingContext2D. The file always loads as an ES module.

### The one rule

`draw` may depend on nothing but `t`. Frames render out of order on several processes and each frame is drawn at several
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
- `setup()`: once per worker; load images here into module variables.
- `fonts: { Inter: './fonts/Inter-Bold.ttf' }`: ship font files when the look matters; system fonts differ by machine.
- `tempo`: beats per minute, shared by the score and the check. `sound: { key, groove, hits, voice, music }`: see `score.md`.

## 4. Check, every time you change something

```bash
npx shutter check scene.js                     # sync: the picture against the tempo, flat bars, unscored jumps
npx shutter sheet scene.js --out sheet.png     # 12 frames across the clip; open the image and look
npx shutter still scene.js --at 2.4 --out f.png   # one full-size frame, for a detail or the middle of a fast move
```

`check` prints the clip's activity over a ruler of bar numbers, the share of picture changes that start on the grid,
and findings. ERROR: a jump that is neither a declared cut nor a transition. WARN: a cut off the grid, a bar where
nothing changes, a blank first frame. NOTE: a change between the eighths, a big change with no hit or groove onset
under it. Fix errors and warnings; treat notes as a list to read. Then look at the sheet for what a program cannot
judge: is the subject obvious in each frame, is text inside the frame and readable, does anything overlap.
`--count 24` or `--at 1.9,2.0,2.1` for a closer look.

## 5. Render and report

```bash
npx shutter render scene.js --out out.mp4 --json                          # draft, a few seconds
npx shutter render scene.js --out out.mp4 --scale 2 --resize 1080x1920    # supersampled final, about 4x slower
```

Tell the user where the file is, how long it is, what you checked, and anything you could not verify. You cannot
hear the score: say so, and give its tempo, key, groove and where the main hits land.

## Things that go wrong

- **The press and its result do not line up.** Give the pointer's stop, the reaction and the score's hit the same
  beat constant; three numbers that are meant to agree should be one name.
- **Text off screen.** `fitFont(ctx, text, maxWidth, size)` or `reveal(..., { maxWidth })`. On vertical video keep
  text inside x 80 to 1000 and y 250 to 1500: phone UI covers the top and bottom.
- **State leaking between elements.** Wrap each element in `ctx.save()` / `ctx.restore()`; `pose()` does it for you.
- **A ghost digit over a number.** It used `t` instead of the frame's time. See the one rule.
- **A move looks like a jump.** Too fast for its distance, or it crosses an undeclared cut. `still` the middle frame.
- **A flat bar.** The check names it. Put an event on its downbeat, or shorten the shot by half a bar.
- **Sound and picture feel loose.** A time was written in seconds instead of from the grid. `g.beat(n)` everywhere.
- **Slow render.** Cache a static background into an offscreen canvas in `setup()`.

## Licence

shutterjs is free for companies under 100 people and under 1M USD revenue (PolyForm Small Business). Larger
companies need a commercial licence: see COMMERCIAL.md in the package. Mention it if the user is clearly one.
