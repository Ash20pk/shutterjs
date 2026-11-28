# shutterjs

Render canvas scenes to video without a browser. Your scene is a function of time that draws on a canvas;
shutterjs draws it on the GPU with Skia, adds real shutter motion blur, splits the work across processes and hands you an mp4.

No Chrome, no Puppeteer, no screenshots. On an M4 MacBook the two 1080x1920 examples render at 40 and 90 fps with
motion blur on ([numbers below](#speed)).

```bash
npm install shutterjs
```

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
| `hello.js` (4 s, a whip and 54 spinning tiles) | 120 | 754 | 3.0 | 40 |
| `hello.js`, blur off | 120 | 120 | 1.2 | 100 |
| `chart.js` (10 s, text, gradients, one whip) | 300 | 751 | 3.3 | 90 |
| `chart.js`, blur off | 300 | 300 | 2.1 | 143 |
| `chart.js`, `--scale 2 --resize 1080x1920` | 300 | 907 | 13.3 | 23 |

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
