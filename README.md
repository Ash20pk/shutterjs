# shutterjs

Launch videos from code. Describe what you are launching to your coding agent, pick one of the angles it pitches,
and get the video: your product's interface rebuilt and animated, kinetic type, a pointer that drives it, sound,
real motion blur. In vertical, wide and square from one file, as mp4 or GIF.

```bash
npm install shutterjs
npx shutter skill          # teach Claude Code, Codex and other agents how to direct and build with it
```

> "Make a 12 second launch video for my app. It turns rambling voice memos into a tidy to-do list."

The agent comes back with three directions, each with its first second, its beats and its last frame. You pick.
It writes one JavaScript file, checks its own pacing and frames, and renders. Ten seconds of video takes about
five seconds to render on a laptop, so changing your mind is cheap.

Under it is a renderer you can use directly: a scene is a function of time that draws on a canvas, drawn on the GPU
with Skia, blurred with a real shutter, split across processes. No Chrome, no Puppeteer, no screen recording.
On an M4 MacBook the 1080x1920 examples render at 40 to 80 fps with motion blur on ([numbers below](#speed)).

## A launch video in one file

[`examples/launch.js`](examples/launch.js) is a complete one for a made-up app: a typed hook, the app on a phone, a
pointer pressing a button, the result counting up, a push in, an end card with the call to action, and a soundtrack.

```bash
npx shutter render examples/launch.js --out launch.mp4 --format all    # launch-tall.mp4, launch-wide.mp4, launch-square.mp4
npx shutter render examples/launch.js --out launch.gif --format wide   # for a README or a gallery
```

```js
import { scene, timeline, brand, backdrop, headline, endCard } from 'shutterjs';

export default ({ width: W, height: H, safe }) => {          // called once per format
  const look = brand({ accent: '#6c7dff' });                 // one accent, one typeface (Inter ships with it)
  const tl = timeline([
    { name: 'hook', dur: 2.5, draw: (ctx, t) => headline(ctx, 'Splitting the bill\ntakes one tap.', t, look, { box: safe, at: -0.25, accent: ['one'] }) },
    { name: 'end', dur: 2.5, transition: 'zoom', draw: (ctx, t) => endCard(ctx, t, look, { width: W, height: H, name: 'Tally', tagline: 'Split it in one tap', cta: 'Get Tally free', url: 'tally.app' }) },
  ], { width: W, height: H });
  return scene({
    width: W, height: H, duration: tl.duration, cuts: tl.cuts, motion: tl.motion,
    draw(ctx, t, info) { backdrop(ctx, t, look, { width: W, height: H }); tl.draw(ctx, t, info); },
    sound: { events: [{ at: tl.start('end') - 0.1, sound: 'whoosh' }, { at: tl.start('end') + 0.25, sound: 'thud' }] },
  });
};
```

## The renderer on its own

```js
// hello.js
import { scene, spring } from 'shutterjs';

export default scene({
  width: 1080,
  height: 1920,
  duration: 3,
  background: '#0b0f17',
  draw(ctx, t) {
    const s = spring(t - 0.3);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 120px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('hello', 540, 960 + (1 - s) * 300);
  },
});
```

```bash
npx shutter render hello.js --out hello.mp4
npx shutter still hello.js --at 1.2 --out frame.png
```

Needs Node 20.6+ and ffmpeg on your PATH. Install the package first: the command is `shutter` but the package is
`shutterjs`, so a bare `npx shutter` in a folder without it fetches something else.

## Writing scenes

A scene is `scene({ width, height, duration, draw })` as the default export of a `.js` / `.mjs` file
(`.ts` works too, on Node 22.6+). Write it with `import` / `export` whatever your `package.json` says about
`"type"`: scene files are always loaded as ES modules.

- **`draw(ctx, t, info)`** gets a standard 2D canvas context, already scaled, so you draw in scene units.
  It has to be a pure function of `t`: workers render frames out of order, and motion blur draws several
  instants per frame. Keep state out of it, or derive it from `t`.
- **`cuts: [2.2, 5]`** marks hard cuts. Motion blur never mixes the two sides of a cut, so a cut stays a cut.
- **`motion(t0, t1)`** (optional) returns how far the fastest thing on screen moves between `t0` and `t1`.
  With it, quiet frames take 2 samples and a whip pan takes up to 32. Without it every moving frame takes 6.
- **`setup()`** runs once per worker: load images (`loadImage` is exported) and fonts here.
- **`fonts: { Inter: './Inter-Bold.ttf' }`** registers font files.

Helpers, all pure functions of time: `spring`, `springAt`, `keys` (keyframes), `ease.*`, `progress`, `lerp`,
`clamp`, `hash` (deterministic random), `camera` and `mixCamera`.

See `examples/hello.js` for a whip, a spring, a cut and a camera push, and `examples/chart.js` for a bar chart
with text, gradients and a camera whip.

## Moves, interface, sound

The primitives above are enough for anything, but a launch clip is built from bigger pieces. They ship too, and
`examples/launch.js` uses all of them in 150 lines: a typed hook, a rebuilt phone app, a pointer that presses a
button, the result counting up, a camera push, an end card and a soundtrack.

```js
import { timeline, kinetic, enter, pose, pointer, drawPointer, cameraPath, frameOn, ui, layout, themes } from 'shutterjs';
```

- **Moves.** Entrances and exits as springs (`enter.rise`, `enter.pop`, `exit.lift`), kinetic type that arrives a word
  at a time (`kinetic`), numbers that count and text that types, shared-element `carry`, a `pointer` that travels and
  presses on time, hand-drawn marks (`underline`, `circleOn`, `arrowOn`, `tickOn`), `cameraPath` / `frameOn` /
  `shake`, and `timeline` for shots with push, zoom and fade transitions.
- **Interface.** A flex-style `layout` that returns every element's rectangle by name, and painters for the things
  product videos are made of: `ui.panel`, `ui.button`, `ui.field`, `ui.bubble`, `ui.toggle`, `ui.bar`, `ui.icon`,
  `ui.phone`, `ui.appWindow`. Screenshots and SVGs go in with `ui.cover` / `ui.contain`, and `ui.regionOf` maps a
  region of one to the screen so you can point at it.
- **Sound.** `scene({ sound: { events: [{ at: 2.2, sound: 'click' }], voice, music } })`. Ten effects synthesised in
  the library (`pop`, `click`, `key`, `whoosh`, `thud`, `chime`...) sharing one room, voice files laid end to end
  with `voiceTrack`, subtitles with `captionsFor` and `captions`, music that ducks under the voice. Mixed and muxed
  on render.
- **A pacing check.** `npx shutter check scene.js` watches the clip at low resolution and reports dead stretches,
  pops that should be cuts or moves, a clip that is stills with jumps between them, an empty first frame, and the
  times where the picture changes most, which is where the sounds go.

```
$ npx shutter check examples/launch.js
10.0s at 30 fps, 7% still
0s ▂▁▁▁▁▁▁▁▁▁▁▁▁▁▁▂▅▄▂▁▁▁▁▁▁▁▁▁▂▂▁▁▁▂▂▃▃▃▂▁▁▁▁▁▁▁▆█▁▁▁▁▁▁▁▁▁▁▁▁ 10.0s
hits: 2.80 6.00 7.90
ok
```

The full reference is in [`skill/moves.md`](skill/moves.md), [`skill/ui.md`](skill/ui.md) and
[`skill/sound.md`](skill/sound.md): written for agents, readable by people.

## Use it from a coding agent

shutterjs ships a skill that teaches an agent how to write a scene, check it on still frames and render it.
Install it into your project once:

```bash
npx shutter skill            # this project: .claude/skills/shutterjs and .agents/skills/shutterjs
npx shutter skill --global   # every project: ~/.claude/skills and ~/.agents/skills
```

`.claude/skills` is read by Claude Code, `.agents/skills` by Codex and other agents that follow the same
convention. For anything else, `npx shutter skill --print` gives you the folder to point it at. Then ask in plain
words: "make a 10 second vertical video of a bar chart growing".

Agents can't watch a video, so there is a command made for them:

```bash
npx shutter sheet scene.js --out sheet.png     # 12 frames from across the clip, each labelled with its time
npx shutter render scene.js --out out.mp4 --json
```

The sheet is one image the agent can open to see whether the whole clip reads before it renders. `--json` prints
the result (path, size, frame count, seconds) as one line.

## Options

| flag | default | |
|---|---|---|
| `--scale` | 1 | pixel density. `--scale 2 --resize 1080x1920` supersamples |
| `--fps` | scene's | |
| `--shutter` | 180 | shutter angle in degrees, 0 turns blur off |
| `--samples` | 6 | samples per moving frame, without a `motion()` hint |
| `--gap` | 10 | target pixels between samples, with a `motion()` hint. Lower is smoother and slower |
| `--workers` | half the cores | they share one GPU, so more is not faster |
| `--cpu` | off | draw on the CPU |
| `--from` / `--to` | whole clip | frame range |
| `--audio` | | soundtrack to mux in |
| `--crf` | 16 | x264 quality |

The same options are available from code:

```js
import { render } from 'shutterjs';
await render('hello.js', { out: 'hello.mp4', scale: 2, resize: [1080, 1920], audio: 'mix.wav' });
```

## Speed

`npm run bench` renders the examples with the default settings. On an Apple M4 (10 cores, 5 workers, Metal),
Node 22, best of 3:

| scene | frames | captures | seconds | fps |
|---|---|---|---|---|
| `hello.js` (4 s, a whip and 54 spinning tiles) | 120 | 754 | 2.8 | 42 |
| `hello.js`, blur off | 120 | 120 | 1.1 | 108 |
| `launch.js` (10 s, phone UI, pointer, camera push, sound) | 300 | 752 | 4.2 | 71 |
| `chart.js` (7 s, text, gradients, one whip) | 210 | 571 | 2.6 | 82 |
| `chart.js`, blur off | 210 | 210 | 1.5 | 139 |
| `chart.js`, `--scale 2 --resize 1080x1920` | 210 | 727 | 11.2 | 19 |

A capture is one draw of your scene. Motion blur costs captures, so the fps you get depends on how much of the clip
is moving and how heavy one draw is. A `motion()` hint is the cheapest speed-up: still and slow frames stop paying
for samples they don't need.

Built and measured on macOS. Linux is covered by the test suite in CI, on the CPU renderer since CI machines have
no GPU; Vulkan on Linux and Windows are what skia-canvas supports but have not been benchmarked here.

## How it works

1. Each worker process loads your scene once and owns a GPU-backed Skia canvas (Metal on macOS, Vulkan on Linux).
2. The coordinator hands out chunks of frames as workers free up, so a slow scene doesn't leave the others idle.
3. For each frame the shutter is open for `angle / 360 / fps` seconds around `t`, clipped at cuts. The scene is drawn at
   several instants inside that window and the samples are averaged in linear light, the way a sensor adds up light.
   If the first and last instants are identical, the frame is still and the middle samples are skipped.
4. Frames go to ffmpeg as raw RGB, one H.264 segment per chunk. Segments are joined without re-encoding and the audio is added.

## Licence

[PolyForm Small Business 1.0.0](LICENSE.md). Free for companies and sole proprietors with fewer than 100 people and
under 1M USD revenue. Larger companies need a commercial licence: see [COMMERCIAL.md](COMMERCIAL.md).
