// A module loader hook: lets a scene written with import/export load from a `.js` file even when the nearest
// package.json says "type": "commonjs" (what `npm init` writes) or says nothing. Runs on Node's loader thread.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ESM = /^\s*(?:import\s*(?:[\w$*{]|['"])|export\s+(?:default\b|const\b|let\b|var\b|function\b|async\b|class\b|[{*]))/m;

type Loaded = { format?: string; source?: unknown; shortCircuit?: boolean };
type Next = (url: string, context: unknown) => Promise<Loaded>;

export async function load(url: string, context: unknown, nextLoad: Next): Promise<Loaded> {
  if (url.startsWith('file:') && /\.js(?:\?.*)?$/.test(url) && !url.includes('/node_modules/')) {
    const source = await readFile(fileURLToPath(url.replace(/\?.*$/, '')), 'utf8').catch(() => null);
    if (source !== null && ESM.test(source)) return { format: 'module', source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
