# Changelog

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
- Sound: `scene({ sound })` with ten synthesised effects, voice lines, subtitles and a music bed, mixed on render.
  `shutter sound` exports the mix.
- `shutter check`: a pacing check for dead stretches, pops, clips that are mostly held frames, and silent hits.
- Launch kit: `brand` and `backdrop` for the look, `headline`, `pill`, `callout`, `wordmark` and a complete `endCard`.
  Inter ships with the package as the default typeface.
- Formats: export a scene as a function and render it `--format tall`, `wide`, `square` or `all`.
- GIF and WebM output, chosen by the file extension.
