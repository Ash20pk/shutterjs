# Rebuilding the product's interface

To show a product, rebuild the part of its interface that matters and animate that. It is sharper than a screen
recording at any zoom, every element can move, and nothing private leaks into the frame. There is no HTML or CSS
here: you lay boxes out and paint them.

```js
import { ui, layout, themes } from 'shutterjs';
const th = themes.light;      // or themes.dark, or { ...themes.light, accent: '#ff5a36', font: 'Inter' }
```

## From a screenshot to a layout

If the user gives a screenshot, open it and read off: the frame (phone, browser, bare), the three to six elements
that matter for this clip, and the colours. Rebuild those. Replace the rest with `ui.skeleton` lines: detail the
viewer is not meant to read is noise.

## Layout

Describe the boxes once, outside `draw`. You get every named box's rectangle back.

```js
const SCREEN = { x: 233, y: 323, w: 614, h: 1194 };
const R = layout({
  pad: [40, 36], gap: 26,                 // pad: number or [vertical, horizontal]
  children: [
    { id: 'title', h: 60 },
    { id: 'field', h: 104 },
    { id: 'rows', gap: 18, h: 390, children: [{ id: 'r0' }, { id: 'r1' }, { id: 'r2' }] },
    {},                                    // no size: takes the leftover space
    { id: 'send', h: 116 },
  ],
}, SCREEN);
// R.send = { x, y, w, h }
```

A box: `dir: 'col' | 'row'` (default col), fixed `w` / `h` or none (shares what is left, weighted by `grow`), `gap`,
`pad`, `align` across the flow (`start | center | end | stretch`), `justify` along it (`start | center | end | between`).

Aim everything else at these rectangles: the pointer goes to `centre(R.send)`, the camera to `frameOn(R.rows, W, H)`.

## Painters

All take `(ctx, rect, ...)` and an options object with `theme`.

| | |
|---|---|
| `ui.panel(ctx, r, { fill, stroke, radius, shadow })` | a card or surface; `stroke: 'none'` for no border, `shadow` 0 to 1 |
| `ui.label(ctx, r, text, { size, weight, color, align })` | one line, centred vertically, ellipsis if too long |
| `ui.button(ctx, r, text, { kind: 'solid' \| 'soft' \| 'ghost', pressed })` | `pressed: pulse(t, PRESS)` squashes it |
| `ui.field(ctx, r, value, { placeholder, focus, caret })` | `value: typed(text, tf, at)`, `caret: tf` blinks a caret |
| `ui.bubble(ctx, r, text, { side: 'left' \| 'right' })` | chat bubble, wrapped; returns its height |
| `ui.avatar(ctx, r, 'AK', { fill })` | |
| `ui.toggle(ctx, r, on)` | `on` 0 to 1: `springAt(t, at)` |
| `ui.bar(ctx, r, u, { fill })` | progress bar |
| `ui.skeleton(ctx, r, lines)` | grey placeholder lines |
| `ui.icon(ctx, name, cx, cy, size, color)` | check, close, plus, search, arrow-right, arrow-up, play, heart, star, send, menu, bell, user, spark |

## Frames

```js
const screen = ui.phone(ctx, { x: 210, y: 300, w: 660, h: 1240 }, { screen: th.bg });   // returns the screen rect
ui.clip(ctx, screen, 70, () => { /* draw the app; nothing spills past the rounded screen */ });

const body = ui.appWindow(ctx, { x: 160, y: 140, w: 1600, h: 800 }, { url: 'tally.app' });   // or { title: 'Tally' }
```

Bring a whole device in as one thing: `pose(ctx, enter.rise({ at: 0, distance: 260 })(t), W / 2, H / 2, () => { ...phone and contents... })`.

## Making it feel alive

- Lists arrive staggered: `pose(ctx, enter.rise({ at: A + i * 0.07 })(t), ...)` per row.
- Values change in place with `counter(tf, ...)` and a `pulse` kick on the row that changed.
- A press is three things at one time: `pointer` stop with `press: true`, `ui.button({ pressed: pulse(...) })`, `ripple`.
  Then the reaction starts 0 to 0.1s later. Add a `click` sound at the same time.
- After the reaction, push the camera in on the result with `cameraPath` and `frameOn`.

## Real screenshots and logos

```js
import { loadImage, ui } from 'shutterjs';
let shot;
export default scene({
  async setup() { shot = await loadImage('./shots/dashboard.png'); },   // PNG, JPG, SVG
  draw(ctx, t) {
    const placed = ui.contain(ctx, shot, { x: 60, y: 300, w: 960, h: 1200 });   // whole picture; returns where it landed
    const btn = ui.regionOf(shot, placed, { x: 1240, y: 88, w: 180, h: 56 });   // a region given in the picture's pixels
    // aim at btn: spotlight(ctx, btn, u, { width: W, height: H }), circleOn(ctx, btn, u), frameOn(btn, W, H)
  },
});
```

`ui.cover(ctx, img, r, { radius, focus: [0.5, 0] })` fills a box, cropping; `focus` picks what survives.
A screenshot is one flat picture: you can frame it, spotlight parts and draw on it, but its contents cannot move.
When something inside has to change (a number, a button press), rebuild that element with the painters and draw it
over the screenshot at its `regionOf` rectangle.
