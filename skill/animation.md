# Animation

Everything here is imported from 'shutterjs'. All of it is stateless: you pass the time, it returns what to draw.

## Poses: entrances and exits

A move returns a pose (offset, scale, rotation, opacity) for time `t`. `pose()` draws something in it.

```js
const m = enter.rise({ at: 1.2 });                      // make it once, outside draw if you like
pose(ctx, m(t), cx, cy, () => drawCard(ctx));           // (cx, cy): the point it scales and turns around
```

| entrance | what it does |
|---|---|
| `enter.rise` / `enter.drop` | comes up from below / down from above (`distance`, default 90) |
| `enter.left` / `enter.right` | slides in from that side (default 160) |
| `enter.pop` | scales up from small with a little overshoot |
| `enter.land` | scales down from large, lands on the frame: titles, logos |
| `enter.swing` | rises with a tilt |
| `enter.fade` | opacity only (`dur`) |

Options: `{ at, distance, spring: { stiffness, damping } }`. Before `at` the thing is invisible.

Exits: `exit.fade`, `exit.sink`, `exit.lift`, `exit.left`, `exit.right`, `exit.shrink` with `{ at, dur, distance }`.
In and out together: `combine(enter.rise({ at: 1 }), exit.lift({ at: 4 }))`.

Stagger a group: `items.forEach((it, i) => pose(ctx, enter.pop({ at: 1 + i * 0.08 })(t), ...))`.

`pulse(t, at, dur = 0.24)` is a 0 → 1 → 0 bump: the squash of a pressed button, the kick of a number that just
changed (`scale: 1 + 0.04 * pulse(t, at)`).

## Text that arrives

Set `ctx.font` and `ctx.fillStyle` first. (x, y) is the first baseline.

```js
ctx.font = 'bold 110px sans-serif';
ctx.fillStyle = '#fff';
const box = reveal(ctx, 'Splitting the bill takes one tap.', W / 2, 800, t, {
  at: 0.2,                 // first piece arrives
  gap: 0.07,               // seconds between pieces
  by: 'word',              // or 'char', 'line'
  maxWidth: 900,           // wraps
  align: 'center',         // or 'left', 'right'
  accent: { one: '#ffb347' },                 // words in another colour
  move: at => enter.pop({ at }),              // the entrance each piece makes; default a short rise
  out: 3.5,                // everything fades together at this time
});
// box = { width, height, lines, end }   end: when the last piece has settled
```

- `wrapLines(ctx, text, maxWidth)`, `fitFont(ctx, text, maxWidth, size, 'bold {}px sans-serif')` → the size that fits.
- `typed(text, tf, at, cps = 28)` → the part typed so far. Pass the frame's time.
- `counter(tf, at, dur, from, to)` → a number easing between two values. Pass the frame's time, then format it:
  `'$' + counter(tf, 2, 0.7, 0, 28).toFixed(2)`.

## Morphs

One element glides and resizes into the next place it is needed.

```js
const box = morph(listRow, heroCard, t, { at: 2.4 });   // a Rect { x, y, w, h } springing from one to the other
ui.panel(ctx, box);
```

`mixRect(a, b, u)`, `centre(r)`, `inset(r, n)`, `rect(x, y, w, h)` are the small helpers around it.

## The pointer

Give the pointer stops; it leaves early enough to arrive on time, and presses on arrival. Use one beat constant for
the stop, the reaction and the score's hit.

```js
const PRESS = g.beat(7.5);
const STOPS = [
  { at: 1.2, x: 900, y: 1500 },                         // where it starts
  { at: PRESS, x: btn.x, y: btn.y, press: true },
];
// in draw, after everything it should sit on top of:
ui.button(ctx, btnRect, 'Split', { pressed: pulse(t, PRESS - 0.04, 0.26) });
ripple(ctx, btn.x, btn.y, t, PRESS, { radius: 140 });
drawPointer(ctx, pointer(STOPS, t), { size: 70 });
```

`pointer()` returns `{ x, y, press, alpha }`.

## Marks drawn by hand

Each takes `u` from 0 to 1 for how much is drawn. Set `ctx.strokeStyle` and `ctx.lineWidth` first.

- `underline(ctx, x, y, width, u, seed)`
- `circleOn(ctx, rect, u, seed)`: a loop around something
- `arrowOn(ctx, [x0, y0], [x1, y1], u, { bend })`
- `tickOn(ctx, x, y, size, u)`, `strikeOn(ctx, rect, u)`
- `strokeOn(ctx, [[x, y], ...], u)`: any polyline that draws itself
- `spotlight(ctx, rect, u, { width: W, height: H })`: dims everything but one box

Drive `u` with `ease.outCubic(progress(t, at, at + 0.4))`.

## Camera

```js
const cam = cameraPath([
  { at: 0, x: W / 2, y: H / 2 },                              // holds here
  { at: 3.9, dur: 0.9, ...frameOn(resultRect, W, H, 1.4) },   // arrives on the detail at 3.9
], t);
const s = shake(t, PRESS, { amp: 8 });                        // optional: something landed
ctx.save();
camera(ctx, { ...cam, x: cam.x + s.x, y: cam.y + s.y, zoom: cam.zoom * (1 + 0.006 * t) }, W, H);
// draw the world
ctx.restore();
```

`frameOn(rect, W, H, pad)` is the framing that fills the frame with one box. The `* (1 + 0.006 * t)` is a slow drift:
it keeps holds from going dead.

## Shots and transitions

```js
const tl = timeline([
  { name: 'hook', beats: 4, draw: hook },
  { name: 'app', beats: 8, draw: app, transition: 'push-up' },
  { name: 'end', beats: 4, draw: endCard, transition: 'zoom', transitionBeats: 0.5 },
], { width: W, height: H, tempo: 104 });
```

With a `tempo`, shots take `beats` and transitions last one beat unless `transitionBeats` says otherwise. Without
one, use `dur` and `transitionDur` in seconds.

Each shot's `draw(ctx, t, info, tf)` gets its own clock starting at 0 (`tf` is the frame-time version).
`transition` is how a shot arrives: `'cut'` (default, declared in `tl.cuts`), `'fade'`, `'push-left'`, `'push-right'`,
`'push-up'`, `'push-down'`, `'zoom'`. During a transition both shots are on screen and the outgoing one keeps running.

`tl.duration`, `tl.cuts`, `tl.draw` go straight into `scene()`. `tl.start('app')` is when that shot
begins, in seconds; `tl.beat(n)` turns beats into seconds.
