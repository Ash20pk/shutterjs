# Launch videos

The job shutterjs is built for: the short video that announces a product, a feature or a release. Read this before
pitching one.

## What a launch video has to do

In order: stop the scroll, show the product doing its one thing, prove it, say where to get it. Most are watched
muted, on a phone, once. So the story has to work with no sound and no voice, the product has to be on screen within
three seconds, and the last frame has to hold the name and the address long enough to read.

## Structures by length

Pick one and fill in the bar chart. Bars are 4 beats; at 96 bpm a bar is 2.5 s, at 120 bpm 2 s.

**4 to 6 bars: one feature, one action.** The default.

| bar | picture | score |
|---|---|---|
| 1 | Hook: the outcome as a line of type, or the result already on screen | bare: a stab, an arpeggio |
| 2 | The product arrives; one action (type, press, drag) on a beat | groove enters |
| 3 | The result lands; push in on it | bell on the result; rest the last half bar, riser |
| 4 | End card: name, line, call to action, address | kick + stab on the downbeat, parts a beat apart |

**10 to 14 bars: three features.** Hook bar, then three product moments of two bars each, each with its own short
label, then the end card. Give every moment the same shape (label on beat 1, action on beat 3, result on the next
downbeat) so the pattern is felt; change the groove's chord or style for the last one.

**20 to 28 bars: a story.** Problem (the old way, 4 bars, groove in `half`), turn (the product arrives, 2 bars,
groove switches to `pulse` or `four`), three moments (4 bars each), proof (a number, a quote, logos, 2 bars), end
card. Usually wants a voice-over: see `score.md`.

## Hooks that work for a launch

- **The outcome, stated flat.** "Splitting the bill takes one tap." Not "Introducing Tally".
- **The result first.** Open on the finished thing (the tidy list, the chart, the sent invoice), then show how.
- **The number.** "4 minutes of rambling. 5 to-dos. 2 seconds."
- **The old way, mid-pain.** Start inside the problem, already happening.

Never open on a logo, "Introducing", a loading state or an empty screen. The name goes at the end, where it is the
answer to "what was that?".

## Three shapes from one file

A launch needs the same video for different places:

| format | size | where it goes |
|---|---|---|
| `wide` | 1920x1080 | the website, X, LinkedIn, YouTube, a launch page |
| `tall` | 1080x1920 | Reels, Shorts, TikTok, stories |
| `square` | 1080x1080 | feeds where you do not control the crop |

Write the scene as a function and all three come from one file:

```js
export default ({ width: W, height: H, safe, wide, tall, square, pick }) => {
  const look = brand({ accent: '#6c7dff' });
  const k = pick({ tall: 1.0, wide: 0.76, square: 0.74 });       // a value per format; missing ones fall back to tall
  // ... shots that read W, H, safe and pick ...
  return scene({ width: W, height: H, duration: tl.duration, /* ... */ });
};
```

```bash
npx shutter check scene.js --format wide
npx shutter sheet scene.js --out sheet-wide.png --format wide
npx shutter render scene.js --out launch.mp4 --format all        # launch-tall.mp4, launch-wide.mp4, launch-square.mp4
npx shutter render scene.js --out launch.gif --format wide       # a GIF for a README or a gallery
```

- `safe` is the box text must stay inside for that format.
- Design the product once at a fixed size (a phone at 660x1240, a window at 1400x900) and place it with
  `ctx.translate` and `ctx.scale` per format, rather than laying it out three times.
- Tall and square: the product fills the frame, type sits above or below it. Wide: product on one side, a short
  headline on the other; the wide frame has room to say what is happening.
- Check and sheet **each** format. A layout that works tall will often overlap wide.

Ask which formats the user needs if they have not said. If they only want one, a plain `scene({...})` is fine.

## The look

Decide it once. Everything else reads from it.

```js
import { brand, backdrop, glow, headline, pill, callout, wordmark, endCard } from 'shutterjs';

const look = brand({ accent: '#6c7dff' });                 // mode: 'dark' (default) or 'light'; bg and font optional
const app = brand({ accent: '#6c7dff', mode: 'light' }).theme;   // a theme for the interface kit

draw(ctx, t, info) {
  backdrop(ctx, t, look, { width: W, height: H });         // first, under every shot: 'glow' (default), 'grid', 'dots', 'plain'
  tl.draw(ctx, t, info);
}
```

- **One accent.** Use the product's brand colour if the user gave one; ask if there is a brand, do not invent one
  for a real product. `look.accent`, `look.ink`, `look.muted`, `look.bg` are the only colours a clip needs, plus
  the product's own interface colours.
- **Type.** Inter ships with the library and is the default: `look.type(800, 120)` gives the font string and
  `ctx.letterSpacing = look.tracking(120)` sets big type tight. Use the user's brand font if they give a file
  (`fonts: { Brand: './Brand.ttf' }`, then `brand({ font: 'Brand' })`). Two weights are enough: 800 for headlines,
  500 for everything else.
- **Depth.** `glow(ctx, x, y, radius, look.accent)` behind the product lifts it off the background.
  `ui.panel(..., { shadow: 1 })` for cards. Keep the backdrop quiet; it is there so holds are not flat.
- `mixColor(a, b, u)` and `alpha(hex, a)` for the odd in-between colour.

## The parts

```js
// A headline: sized to fit its box, tight, arriving a word at a time. "\n" breaks lines.
const h = headline(ctx, 'Splitting the bill\ntakes one tap.', t, look, {
  box: { x: safe.x, y: safe.y + 200, w: safe.w, h: 420 },   // where it sits
  at: -0.25,                                                 // negative: already arriving on frame 0
  accent: ['one'],                                           // words in the accent colour
  size: 130, align: 'center',                                // size is a maximum
});
// h.rect is where the type ended up; h.end is when it has all arrived

pill(ctx, 'Now live', x, y, look, { size: 40 });             // a small label; wrap in pose(enter.pop) to bring it in

// Name a feature: an arrow draws to a rectangle, then the label rises. Needs clear space on that side.
callout(ctx, world(R.split), 'One tap', t, look, { at: 3.2, side: 'left', distance: 160 });

wordmark(ctx, 'Tally', W / 2, H / 2, 120, look, { logo });   // logo: an Image from loadImage, or leave out for a lettermark

// The last shot, complete: name lands, line arrives, button pops, address fades in, slow drift throughout.
const end = (ctx, t) => endCard(ctx, t, look, {
  width: W, height: H, name: 'Tally', tagline: 'Split it in one tap', cta: 'Get Tally free', url: 'tally.app',
});
```

Give the end card at least 2.5 seconds. Use the user's real name, line, call to action and address; if any is
missing, ask, or leave that part out. Never invent a URL.

## Rules for a launch video

- **The product is the star.** Rebuild its real interface with `ui` (see `ui.md`); if the user gave screenshots, match
  them. A generic dashboard nobody recognises sells nothing.
- **Big enough to read on a phone.** The product takes most of the frame's height, and it shows few, large elements:
  four to six rows, not twelve. Nothing a viewer is meant to read is smaller than about 32 units on a 1080 frame.
  If the interface has to be small to fit, show less of it or push the camera in.
- **One action, one result.** Each product moment is a single thing the pointer does and the visible thing that
  comes of it. Cut every step that is not the point.
- **The pointer drives it.** The press and the reaction share a time. The pointer is on the control when it changes,
  and leaves afterwards. A result that happens while the pointer is elsewhere reads as a glitch.
- **Label sparingly.** At most one short line on screen with the product at a time, three to five words.
- **Works muted.** Every moment must be clear from the picture alone; the score is the lift (see `score.md`).
- **Real claims only.** Numbers, customer names and quotes come from the user. Do not make up proof.

## Deliverables

When the clip is approved, hand over what a launch actually uses, and say which is which:

```bash
npx shutter render scene.js --out launch.mp4 --format all --scale 2 --resize 1080x1920   # per format: resize to that format's size
npx shutter render scene.js --out launch.gif --format wide --gif-width 720                # README, gallery, email
npx shutter still scene.js --at 9.4 --out cover.png --format wide                         # a cover / thumbnail frame
```

`--resize` takes one size, so for supersampled finals run each format on its own with its own size.
`examples/launch.js` in the package is a complete launch video in all three formats: read it for the pattern.
