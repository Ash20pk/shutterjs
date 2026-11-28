# Changelog

## 0.1.1

- Motion probe: shapes are paired per kind, by order when both ends of the exposure drew the same number and otherwise
  against the nearest few around the same place, so one shape that appears or vanishes no longer mispairs every shape
  drawn after it. Jumps longer than a quarter of the frame in one exposure (a particle wrapping round the edge) and
  shapes that stay outside the frame no longer count as travel. On a busy 1080x1920 reel this took exposures from
  ~7 to ~2.5 per frame and the render from 6:52 to 1:57, with the same blur on what is actually moving.

## 0.1.0

First release.

- Stateless scenes (draw depends only on the time), drawn on a GPU-backed Skia canvas (skia-canvas 4), no browser.
- Motion blur from a simulated shutter. The renderer measures how far shapes move in each frame from the scene's own
  drawing calls and takes as many exposures as that needs: no hints to write. Declared `cuts` are never blurred across.
- Parallel worker processes pulling chunks of frames, one H.264 segment per chunk, joined without re-encoding.
- `shutter render` and `shutter still` on the command line, `render()` and `still()` from code.
- Helpers: `spring`, `springAt`, `keys`, `ease`, `progress`, `lerp`, `clamp`, `hash`, `camera`, `mixCamera`.
- Scene files load as ES modules even inside a `"type": "commonjs"` package.
- Chunk size adapts to the clip length, so short clips use every worker.
- `shutter sheet`: a contact sheet of frames across the clip, for checking a scene without watching it.
- `shutter skill`: installs the bundled agent skill for Claude Code, Codex and other agents. `--json` on `render`.
- Animation: spring in and out animations, text that arrives word by word, counters and typed text, morphs, a pointer that presses on time,
  hand-drawn marks, camera paths, and `timeline` with push, zoom and fade transitions between shots.
- Interface kit: `layout` plus painters (panel, button, field, bubble, toggle, bar, icon, phone, app window) and
  helpers for screenshots.
- Tempo: `scene({ tempo })`, `grid(bpm)` for beats and bars in seconds, and `timeline` shots measured in `beats`.
- Score: `scene({ sound: { key, groove, hits, voice, music } })`. A generated groove (`pulse`, `four`, `half`,
  `broken`) with rests and chords, hits from ten synthesised instruments playing scale degrees of the key, a
  tempo-synced ping-pong echo, voice lines snapped to beats, subtitles and a ducked music bed. `shutter sound` exports it.
- `shutter check`: a sync check against the tempo: changes on and off the grid, cuts off the beat, flat bars,
  unscored jumps, and jumps that should be cuts or transitions.
- Launch kit: `brand` and `backdrop` for the look, `headline`, `pill`, `callout`, `wordmark` and a complete `endCard`.
  Inter ships with the package as the default typeface.
- Formats: export a scene as a function and render it `--format tall`, `wide`, `square` or `all`.
- GIF and WebM output, chosen by the file extension.
