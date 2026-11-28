# The score

A shutterjs clip is written to a tempo. Pick the tempo first, give shots lengths in beats, and the soundtrack is
music on that same grid: a groove the library plays for you, plus hits you place on the moments that matter. Every
hit is an instrument playing a note of the clip's key, so the clip sounds like one short piece of music rather than
a string of effects. Everything is synthesised, so nothing has to be downloaded or licensed.

```js
import { scene, timeline, grid } from 'shutterjs';

const TEMPO = 96;                     // at 96 bpm a bar is exactly 2.5 seconds
const g = grid(TEMPO);                // g.beat(n), g.bar(n): seconds; g.at(t): the beat at t; g.snap(t, 2): nearest eighth

const tl = timeline([
  { name: 'hook', beats: 4, draw: hook },
  { name: 'app', beats: 8, draw: app, transition: 'push-up' },   // transitions last one beat by default
  { name: 'end', beats: 4, draw: end, transition: 'zoom' },
], { width: W, height: H, tempo: TEMPO });

export default scene({
  // ...
  tempo: TEMPO,
  sound: {
    key: 'F',
    groove: { style: 'pulse', from: 4, to: 15, rest: [[10, 12]] },   // beats
    hits: [
      { beat: 0, play: 'stab', note: 1 },
      { beat: 7.5, play: 'stab', note: 4 },                           // the press, on the 'and' of beat 4 in bar 2
      { beat: 10, play: 'riser', len: 2 },                            // starts at 10, arrives on 12
      { beat: 12, play: 'kick' },
    ],
  },
});
```

You cannot hear the result. Place hits by the rules below, then say what is on the score when you report.

## Tempo

| bpm | feel | a bar is |
|---|---|---|
| 84 to 96 | calm, considered: tools, finance, health | 2.9 to 2.5 s |
| 100 to 112 | default for a product launch | 2.4 to 2.1 s |
| 120 to 128 | energetic: consumer apps, games, a big announcement | 2 to 1.9 s |

96 and 120 make round numbers (a bar is 2.5 s and 2 s). Shots are whole bars or half bars; the hook is usually
one bar, the end card one bar.

## Key

`key: 'C'`, `'F#'`, `'Bb'`, `'Am'`, `'C#m'`. Major is bright and resolved; minor is moodier. A `note` is a scale
degree: 1 is the root, 3 the third, 5 the fifth, 8 the root an octave up; 0 and below go down. `octave` shifts an
instrument's register.

## Instruments

| play | what it is | use it for |
|---|---|---|
| `kick` | a deep drum | the downbeat a shot or the end card lands on |
| `snare` | a crisp drum | a hard cut on beat 2 or 4 |
| `clap` | layered hand clap, echoed | a shot arriving, a reveal |
| `hat` | a short closed hi-hat | a typed character, a small step, ticking along with a list |
| `open` | an open hi-hat | the beat before something lands |
| `pluck` | a plucked string (Karplus-Strong), echoed | items appearing: play them as a rising arpeggio, 1 3 5 or 5 6 8 |
| `bell` | an FM bell, echoed | the result, success, the address on the end card |
| `bass` | a filtered saw bass; `len` in beats | a held note under a moment; the groove already plays one |
| `stab` | a triad on the degree; `len` up to a beat | a press, a title, a change of shot |
| `riser` | detuned saws climbing an octave; `len` in beats | the bar before a reveal: start it `len` beats before |

A hit: `{ beat | at, play, note = 1, octave, vel = 0.7, pan = 0, len }`. `beat` counts from 0 at the start of the
clip; `at` is seconds, for a time you computed some other way.

## The groove

`groove: 'pulse' | 'four' | 'half' | 'broken'`, or an object for more control:

| style | what plays |
|---|---|
| `pulse` | soft kick on every beat, off-beat hats, a long bass note twice a bar. Fits most launches |
| `four` | four on the floor, claps on 2 and 4, off-beat bass. Energetic |
| `half` | half time: kick on 1, snare on 3, eighth hats, one bass note a bar. Weighty, slow-feeling |
| `broken` | syncopated kick and snare, busy hats. Playful |

`{ style, gain = 0.5, from, to, rest: [[fromBeat, toBeat]], chords }`. The bass follows `chords`, one scale degree
per bar (default 1 5 6 4 in major, 1 6 3 7 in minor). The groove's kick briefly pushes the rest of it down, so the
mix breathes.

## How to score a clip

- **Let the groove keep time; let hits mark events.** The groove is the bed. A hit goes where the picture does
  something a viewer should notice: a press, a shot arriving, a result, the name.
- **Leave the hook bare, then drop the groove in.** One stab or a short arpeggio on the hook; start the groove on
  the bar where the product arrives. The entry is the energy.
- **Rest before the reveal.** `rest` the groove for half a bar or a bar before the end card or the big result, put a
  `riser` across the gap, and land the reveal with `kick` plus `stab` on the downbeat.
- **Arpeggios for lists.** Three items appearing are three `pluck`s on rising degrees, a sixteenth apart (0.25 beat),
  panned left to right.
- **Picture on the grid.** Give shots whole beats, put presses and arrivals on beats or eighths (`g.beat(3.5)`), type
  one character per sixteenth. `npx shutter check` reports how much of the picture's change lands on the grid.
- **Levels.** `vel` 0.4 to 0.7 for hits; groove `gain` 0.4 to 0.5. Under a voice the groove steps back by itself;
  keep hits sparse.

`npx shutter sound scene.js --out mix.wav` writes the soundtrack alone. `echo` (default 0.25) sets how much of the
plucks, bells, stabs and claps goes to the ping-pong echo; 0 turns it off.

## Voice-over

Record or generate one audio file per line (any format ffmpeg reads), with whatever voice tool the user has. On
macOS `say -o vo/01.aiff "the line"` works as a placeholder. Lay the lines on the grid, then cut the pictures to them:

```js
import { voiceTrack, captionsFor, captions, grid } from 'shutterjs';

const g = grid(100);
const LINES = ['Splitting a bill should take one tap.', 'Type the total.', 'Everyone gets their share.'];
const vo = voiceTrack(['vo/01.wav', 'vo/02.wav', 'vo/03.wav'], { start: g.beat(4), gap: 0.2, grid: g });
// each line starts on the next beat after the one before ends
// vo.clips[i] = { at, end, duration, file }     vo.end = when the last line finishes
const SUBS = captionsFor(vo, LINES, 4);

export default scene({
  tempo: 100,
  duration: g.bar(Math.ceil(g.at(vo.end + 1) / 4)),      // round up to a whole bar
  draw(ctx, t) {
    // ... the clip ...
    captions(ctx, t, SUBS, { x: W / 2, y: 1500, size: 54, maxWidth: 860, active: '#ffb347', box: 'rgba(0,0,0,0.55)' });
  },
  sound: { key: 'D', groove: 'pulse', voice: vo.clips },
});
```

`captions` draws the current caption; `active` lights the word being spoken. `voiceTrack` reads the files when the
scene loads, so they must exist first. With a voice, the voice leads: the groove and any music duck under it.

## A music file instead

`music: { file, gain = 0.25, duck = 0.6, from = 0 }` mixes a track the user supplies (leave `groove` out). Set
`tempo` to the track's real bpm and `from` so its first downbeat is at 0, and the grid still lines up. Only use a
track the user gave you or one they have the rights to; never fetch one.

## From code or the command line

`--audio mix.wav` replaces the scene's score with a file; `--no-sound` leaves it out.
`writeSoundtrack(spec, duration, 'mix.wav')`, `mix(spec, duration)`, `voice(play, opts)`, `grooveHits` and
`scoreOnsets` are exported.
