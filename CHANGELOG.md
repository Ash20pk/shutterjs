# Changelog

## 0.1.0

First release.

- Scenes as pure functions of time, drawn on a GPU-backed Skia canvas (skia-canvas 4), no browser.
- Shutter motion blur averaged in linear light, with declared `cuts` that blur never crosses and an optional
  `motion()` hint that sizes the sample count per frame.
- Parallel worker processes pulling chunks of frames, one H.264 segment per chunk, joined without re-encoding.
- `shutter render` and `shutter still` on the command line, `render()` and `still()` from code.
- Helpers: `spring`, `springAt`, `keys`, `ease`, `progress`, `lerp`, `clamp`, `hash`, `camera`, `mixCamera`.
- Scene files load as ES modules even inside a `"type": "commonjs"` package.
- Chunk size adapts to the clip length, so short clips use every worker.
- `shutter sheet`: a contact sheet of frames across the clip, for checking a scene without watching it.
- `shutter skill`: installs the bundled agent skill for Claude Code, Codex and other agents. `--json` on `render`.
