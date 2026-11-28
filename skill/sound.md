# Sound

A scene declares its soundtrack next to its pictures, on the same named times. `render` mixes it and adds it to the
video. Effects are synthesised by the library, so nothing has to be downloaded or licensed.

```js
export default scene({
  // ...
  sound: {
    events: [
      { at: tl.start('app') - 0.1, sound: 'whoosh', gain: 0.5, dur: 0.6 },
      { at: PRESS, sound: 'click', gain: 0.7 },
    ],
    voice: [{ at: 0.3, file: 'vo/01.wav' }],
    music: { file: 'music/bed.mp3', gain: 0.2, duck: 0.6 },
  },
});
```

You cannot hear the result. Place sounds by rule, keep gains modest, and tell the user what is on the track.

## Effects

| sound | use it for |
|---|---|
| `pop` | something appearing, a list item landing |
| `blip` | a small confirmation, a count step |
| `tick` | a tiny mechanical step, a toggle |
| `key` | one keystroke: one event per typed character |
| `click` | a pointer press |
| `whoosh` | a transition or a fast move. `dur` matches the move; start it about 0.1s before |
| `swell` | noise building into a moment. `dur` up to about 1s, ending on the moment |
| `thud` | something heavy landing: a title, an end card |
| `rise` | a lift into a reveal |
| `chime` | success, the result arriving |

An event: `{ at, sound, gain = 0.6, pan = 0, dur, pitch = 1 }`. `pan` is -1 left to 1 right; `pitch` 2 is an octave up.

Rules that keep it from sounding like a toy:

- Put a sound on each hit `npx shutter check` lists, and on every press, transition and landing. Nothing else.
- Sounds start with the picture. Whooshes and swells start early so they peak on the move.
- A run of the same sound steps up in pitch: `pitch: 1 + i * 0.12`. Spread a group across `pan`.
- Gains: accents 0.3 to 0.45, main hits 0.5 to 0.7. Under a voice, halve them.
- Leave silence. Three sounds in a second is a lot.

`npx shutter sound scene.js --out mix.wav` writes the soundtrack alone.

## Voice-over

Record or generate one audio file per line (any format ffmpeg reads), with whatever voice tool the user has. If
they have none, on macOS `say -o vo/01.aiff "the line"` works as a placeholder. Then lay the lines end to end and
cut the pictures to them, not the other way round:

```js
import { voiceTrack, captionsFor, captions } from 'shutterjs';

const LINES = ['Splitting a bill should take one tap.', 'Type the total.', 'Everyone gets their share.'];
const vo = voiceTrack(['vo/01.wav', 'vo/02.wav', 'vo/03.wav'], { start: 0.3, gap: 0.25 });
// vo.clips[i] = { at, end, duration, file }     vo.end = when the last line finishes
const SUBS = captionsFor(vo, LINES, 4);          // a few words at a time, spread over each line

const SHOT2 = vo.clips[1].at - 0.15;             // pictures start just before the line that describes them

export default scene({
  duration: vo.end + 1.2,
  draw(ctx, t) {
    // ... the clip ...
    captions(ctx, t, SUBS, { x: W / 2, y: 1500, size: 54, maxWidth: 860, active: '#ffb347', box: 'rgba(0,0,0,0.55)' });
  },
  sound: { voice: vo.clips },
});
```

`captions` draws the current caption; `active` lights the word being spoken (timed evenly across the caption, which
is close enough for short groups). `voiceTrack` reads the files when the scene loads, so they must exist first.

With a voice, the voice is the subject: fewer effects, lower gains, and keep on-screen text to keywords so nobody
has to read and listen at once.

## Music

`music: { file, gain = 0.25, duck = 0.6, from = 0 }`. It fades out at the end and drops under the voice by `duck`.
Only use a track the user gave you or one they have the rights to; never fetch one.

## From code or the command line

`--audio mix.wav` replaces the scene's sound with a file; `--no-sound` leaves it out.
`writeSoundtrack(spec, duration, 'mix.wav')` and `mix(spec, duration)` are exported.
