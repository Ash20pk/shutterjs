# shutterjs

Launch videos from code, made by your coding agent.

Tell Claude Code or Codex what you're launching. It pitches three angles, you pick one, and it builds the video:
your product's interface rebuilt and animated, type that lands on the beat, a pointer that drives the app, a
soundtrack written to the same tempo, and camera-style motion blur. You get vertical, wide and square from one file,
as mp4, WebM or GIF. No browser, no screen recording, no editing timeline.

![A 10 second launch video for a made-up bill-splitting app, rendered with shutterjs](media/launch.gif)

*[`examples/launch.js`](examples/launch.js): 150 lines, renders in about 6 seconds on a laptop.*

## Contents

- [Make a video with your coding agent](#make-a-video-with-your-coding-agent)
- [Writing a good brief](#writing-a-good-brief)
- [Requirements](#requirements)
- [Writing scenes yourself](#writing-scenes-yourself)
- [Building blocks](#building-blocks)
- [Commands](#commands)
- [Speed](#speed)
- [How it works](#how-it-works)
- [Troubleshooting](#troubleshooting)
- [Licence](#licence)

## Make a video with your coding agent

**1. Install it in your project** (any folder with a `package.json` works, `npm init -y` makes one):

```bash
npm install shutterjs
npx shutter skill
```

`shutter skill` copies a skill into `.claude/skills/shutterjs` (read by Claude Code) and `.agents/skills/shutterjs`
(read by Codex and other agents that use the `.agents` convention). That skill teaches the agent how to plan,
write, check and render a video with shutterjs. Use `--global` to install it for every project, or
`npx shutter skill --print` to get the folder path if your agent loads skills from somewhere else.

**2. Ask for a video in plain words:**

> Make a 12 second launch video for my app Memo. It turns rambling voice memos into a tidy to-do list. It's for
> Instagram and TikTok. Our brand colour is #ff6b4a and there's a screenshot in ./assets/app.png.

In Claude Code the skill loads by itself when you ask for a video, or you can call it with `/shutterjs`. In Codex,
mention `$shutterjs` or just ask.

**3. Pick an angle.** The agent replies with three directions before it writes any code. Each one says what's on
screen in the first second, how it unfolds, and the last frame. It recommends one and waits for you.

**4. It builds, checks and renders.** The agent picks a tempo, plans the clip bar by bar, writes one JavaScript
file, and then checks its own work. It can't watch a video, so shutterjs gives it two tools that can:

- `shutter sheet` renders a grid of frames from across the clip into one image the agent can look at, to catch
  text running off the edge, overlaps, or a frame where nothing is happening.
- `shutter check` reads the clip against its tempo and flags cuts that miss the beat, bars where nothing changes,
  and jumps that should have been cuts.

Then it renders and tells you where the file is, how long it is, what it checked, and what it couldn't (it can't
hear the soundtrack, so it tells you the tempo, key and where the hits land).

**5. Change your mind.** A 10 second clip renders in about 5 seconds, so iterating is cheap. Ask for changes like
you would ask an editor: "slower hook", "make the end card wide too", "swap the pop for a riser", "give me a GIF
for the README".

### Prompts that work

- "Make a 15 second vertical launch video for [product]. It [does one thing]. Here's the landing page copy: ..."
- "Announce our new [feature] in 10 seconds. Show the before and after in the same frame."
- "A wide product demo for our homepage: the user types a prompt, hits generate, and the result appears."
- "Animate this chart: [data]. Vertical, 8 seconds, end on the biggest number."
- "Render that in all three formats" / "make a 600px GIF of it" / "final quality please".

## Writing a good brief

The agent does better with specifics. The more of these you give it, the less it has to guess:

- **What the product does, in one sentence**, and who it's for.
- **The one thing to show.** A launch video shows one action and its result. If you list five features, it'll ask
  you to pick.
- **Where it will play.** Reels, Shorts and TikTok mean vertical 1080x1920, and a website or X means wide. Or
  ask for all three.
- **Length.** 8 to 15 seconds is the sweet spot for a launch clip.
- **Your look.** A brand colour and, if you care, a font file. Otherwise it uses Inter, which ships with the package.
- **Screenshots or SVGs** of your interface, if you have them. The agent can rebuild your UI from them or place them
  directly, and point at a region of a screenshot.
- **The end card**: product name, tagline, call to action, URL.

## Requirements

- **Node 20.6 or newer.**
- **ffmpeg** on your PATH (`brew install ffmpeg`, `apt install ffmpeg`, or [ffmpeg.org](https://ffmpeg.org/download.html)).
- **macOS** is where it's built and benchmarked, drawing on the GPU through Metal. **Linux** is tested in CI on
  the CPU renderer, and uses Vulkan when a GPU is available. **Windows** should work through skia-canvas but
  hasn't been tested yet.

Install the package before you run `npx shutter`. The command is `shutter` but the package is `shutterjs`, so a bare
`npx shutter` in a folder without it fetches an unrelated package.

## Writing scenes yourself

You don't need an agent. A scene is a file that exports a `draw` function, and shutterjs calls it with the time:

```js
// hello.js
import { scene, spring } from 'shutterjs';

export default scene({
  width: 1080,
  height: 1920,
  duration: 3,
  background: '#0b0f17',
  draw(ctx, t) {
    const s = spring(t - 0.3);              // 0 to 1, with a little bounce, starting at 0.3 s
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

`ctx` is a standard 2D canvas context, so anything you know about canvas works.

### The one rule

**`draw` may only depend on `t`.** Frames are rendered out of order, across several processes, and each frame is drawn
several times for motion blur. So:

- No counters, no state that builds up between calls, no `Date.now()`, no `Math.random()`. Use `hash(i, 7)` for
  randomness that's the same every time.
- Compute every position, size, opacity and colour from `t`.
- For things that change in steps (digits counting, text typing), use the frame's time (`frameTime(info)`, or the
  4th argument in a `timeline` shot), or motion blur will show two values at once.

### Scene options

| option | |
|---|---|
| `width`, `height`, `duration`, `fps` | size, length in seconds, frame rate (default 30) |
| `draw(ctx, t, info)` | draws one instant |
| `background` | fill colour behind every frame |
| `cuts: [2.2, 5]` | hard cuts. Motion blur never mixes the two sides of a cut. `timeline` fills this in for you |
| `setup()` | runs once per worker, for loading images with `loadImage` |
| `fonts: { Brand: './Brand-Bold.ttf' }` | font files to register. System fonts differ between machines, so ship yours if the look matters |
| `tempo` | beats per minute, shared by the timeline, the soundtrack and `shutter check` |
| `sound` | the soundtrack: key, groove, hits, voice-over, music. See [`skill/score.md`](skill/score.md) |

Scene files always load as ES modules, whatever your `package.json` says about `"type"`. TypeScript scenes work on
Node 22.6 and newer.

### One file, three formats

Export a function instead of a scene and it's called once per format with that format's size and safe area:

```js
import { scene, timeline, brand, backdrop, headline, endCard } from 'shutterjs';

export default ({ width: W, height: H, safe }) => {
  const look = brand({ accent: '#6c7dff' });
  const tl = timeline([
    { name: 'hook', beats: 4, draw: (ctx, t) => headline(ctx, 'Splitting the bill\ntakes one tap.', t, look, { box: safe, accent: ['one'] }) },
    { name: 'end', beats: 4, transition: 'zoom', draw: (ctx, t) => endCard(ctx, t, look, { width: W, height: H, name: 'Tally', tagline: 'Split it in one tap', cta: 'Get Tally free', url: 'tally.app' }) },
  ], { width: W, height: H, tempo: 96 });   // at 96 bpm, 4 beats is 2.5 seconds

  return scene({
    width: W, height: H, duration: tl.duration, cuts: tl.cuts, tempo: 96,
    draw(ctx, t, info) { backdrop(ctx, t, look, { width: W, height: H }); tl.draw(ctx, t, info); },
    sound: { key: 'F', groove: 'pulse', hits: [{ beat: 2, play: 'riser', len: 2 }, { beat: 4, play: 'stab' }] },
  });
};
```

```bash
npx shutter render launch.js --out launch.mp4 --format all    # launch-tall.mp4, launch-wide.mp4, launch-square.mp4
npx shutter render launch.js --out launch.gif --format wide   # GIF or WebM, picked by the extension
```

## Building blocks

The basics above are enough to draw anything. A launch video is built from bigger pieces, and those ship too.

- **Time helpers.** `spring`, `springAt`, `keys` (keyframes), `ease.*`, `progress`, `lerp`, `clamp`, `hash`, and
  `camera` / `mixCamera` for pans, zooms and rotation.
- **Animation.** Spring entrances and exits (`enter.rise`, `enter.pop`, `exit.lift`), text that arrives word by word
  (`reveal`), numbers that count and text that types, shared-element `morph`, a `pointer` that travels and presses on
  time, hand-drawn marks (`underline`, `circleOn`, `arrowOn`, `tickOn`), `cameraPath`, `frameOn`, `shake`, and
  `timeline` for shots with push, zoom and fade transitions.
- **Interface.** A flex-style `layout` that gives you every element's rectangle by name, and ready-made pieces:
  `ui.panel`, `ui.button`, `ui.field`, `ui.bubble`, `ui.toggle`, `ui.bar`, `ui.icon`, `ui.phone`, `ui.appWindow`.
  Screenshots go in with `ui.cover` / `ui.contain`, and `ui.regionOf` tells you where a part of a screenshot landed so
  the pointer can click it.
- **Launch kit.** `brand` and `backdrop` for the look, `headline`, `pill`, `callout`, `wordmark` and a complete
  `endCard`.
- **Soundtrack.** Written to the clip's tempo: a generated groove (`pulse`, `four`, `half`, `broken`), hits from ten
  synthesised instruments (`kick`, `clap`, `hat`, `pluck`, `bell`, `stab`, `bass`, `riser` and more) playing notes of
  the key you choose, voice-over lines snapped to beats, subtitles, and a music bed that ducks under the voice. It's
  mixed and added to the video on render, or exported on its own with `shutter sound`.

The full reference is in [`skill/`](skill): [`launch.md`](skill/launch.md), [`animation.md`](skill/animation.md),
[`ui.md`](skill/ui.md) and [`score.md`](skill/score.md). It's written for agents, and people can read it just as well.

## Commands

```bash
npx shutter render <scene.js> --out out.mp4 [options]   # mp4, .webm or .gif by extension
npx shutter still  <scene.js> --at 1.5 --out frame.png  # one frame
npx shutter sheet  <scene.js> --out sheet.png           # a grid of frames across the clip (--count 12, --at 0.5,1,2, --cols 4)
npx shutter check  <scene.js>                           # the picture against the tempo
npx shutter sound  <scene.js> --out mix.wav             # just the soundtrack
npx shutter skill  [--global] [--print]                 # install the agent skill
```

`shutter check` prints how busy the picture is over a ruler of bars, then what it found:

```
$ npx shutter check examples/launch.js
10.0s at 30 fps, 96 bpm, 100% of changes on the grid
  ▂▂▂▁▁   ▁▁▁▁▁▁▁▁▂▃▅▄▂▁▁▁▁▁▁▁▁▁▃▂▁▁▁▁▂▃▃▄▃▂▁▁▁▁▁▁▂▇█▁▁▁▂▂▁▁▁▁▁▁▁▁
  1               2               3               4                 bars
onsets: 2.57 4.63 5.70 7.63
ok
```

### Render options

| flag | default | |
|---|---|---|
| `--format` | | `tall` (1080x1920), `wide` (1920x1080), `square` (1080x1080) or `all`, for scenes exported as a function |
| `--scale` | 1 | pixel density. `--scale 2 --resize 1080x1920` renders at double size and scales down, for a sharper final |
| `--resize` | | scale the encoded video to `WxH` |
| `--fps` | scene's | |
| `--shutter` | 180 | shutter angle in degrees. Bigger is more blur, 0 turns it off |
| `--gap` | 10 | pixels a shape may travel between exposures. Lower is smoother and slower |
| `--samples` | 4 | exposures for a frame whose motion can't be measured (something appeared or changed shape) |
| `--samples-max` | 32 | most exposures one frame may take |
| `--workers` | half the cores | they share one GPU, so more isn't faster |
| `--cpu` | off | draw on the CPU instead of the GPU |
| `--from` / `--to` | whole clip | frame range |
| `--audio` | | a soundtrack file, used instead of the scene's own sound |
| `--no-sound` | | leave the scene's sound out |
| `--crf` | 16 | x264 quality, lower is better |
| `--gif-width` / `--gif-fps` | 540 / 20 | GIF size and frame rate |
| `--json` | | print the result as one line of JSON (handy for scripts and agents) |

Everything works from code too:

```js
import { render, still } from 'shutterjs';

const result = await render('hello.js', { out: 'hello.mp4', scale: 2, resize: [1080, 1920] });
console.log(result.seconds, result.frames);
```

## Speed

`npm run bench` renders the examples with default settings. Apple M4 (10 cores, 5 workers, Metal), Node 22, best of 3:

| scene | frames | draws | seconds | fps |
|---|---|---|---|---|
| `hello.js` (4 s, a whip and 54 spinning tiles) | 120 | 313 | 1.9 | 65 |
| `hello.js`, blur off | 120 | 120 | 1.3 | 89 |
| `launch.js` (10 s, phone UI, pointer, glow backdrop, sound) | 300 | 717 | 6.5 | 46 |
| `chart.js` (7 s, text, gradients, one whip) | 210 | 486 | 2.9 | 74 |
| `chart.js`, blur off | 210 | 210 | 1.6 | 128 |
| `chart.js`, `--scale 2 --resize 1080x1920` | 210 | 638 | 9.4 | 22 |

A draw is one call to your scene's `draw`. Frames where nothing moves take one draw, and a fast pan can take 32, so
your speed depends on how much of the clip is moving and how heavy one draw is. If a render feels slow, draw static
backgrounds once into an offscreen canvas in `setup()` and reuse it.

## How it works

1. Each worker process loads your scene once and owns a GPU-backed Skia canvas
   ([skia-canvas](https://github.com/samizdatco/skia-canvas): Metal on macOS, Vulkan on Linux).
2. The coordinator hands out chunks of frames as workers free up, so one slow stretch doesn't leave the others idle.
3. For each frame the shutter is open for `angle / 360 / fps` seconds around `t`, stopping at cuts. Before drawing
   anything, the renderer runs your scene against a context that only records where each shape lands, once for each
   end of that window. The furthest any shape travelled decides how many exposures the frame gets: one if nothing
   moved, up to 32 for a fast pan. You never describe the motion yourself. The exposures are averaged in linear light,
   the way a camera sensor collects it.
4. Frames go to ffmpeg as raw pixels, one H.264 segment per chunk. Segments are joined without re-encoding and the
   soundtrack is added.

## Troubleshooting

**`ffmpeg: command not found`.** Install ffmpeg and make sure it's on your PATH.

**`npx shutter` runs something else.** Run `npm install shutterjs` in that folder first.

**Text looks different on another machine.** `sans-serif` and system fonts vary between machines. Use Inter (bundled,
`font: 'bold 80px Inter'`) or register your own font file with `fonts`.

**A number shows two digits at once, ghosted.** It's using `t` where it should use the frame's time. See
[the one rule](#the-one-rule).

**A move looks like a jump.** Either it's too fast for the distance it covers, or it crosses a cut you didn't
declare. Run `npx shutter still scene.js --at <time>` on the middle of the move to see it.

**My agent doesn't seem to know about shutterjs.** Run `npx shutter skill` in the project and start a new session.
If your agent reads skills from another folder, copy the one `npx shutter skill --print` shows.

**Linux without a GPU.** Rendering falls back to the CPU on its own, or force it with `--cpu`. It's slower but the
output is the same.

## Licence

[PolyForm Small Business 1.0.0](LICENSE.md). Free, commercial work included, for companies with fewer than 100
people and under 1M USD in revenue. Sole proprietors and freelancers count. Larger companies need a commercial
licence: see [COMMERCIAL.md](COMMERCIAL.md).

Inter is included under the SIL Open Font License ([fonts/Inter-LICENSE.txt](fonts/Inter-LICENSE.txt)).
