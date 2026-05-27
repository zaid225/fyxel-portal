#!/usr/bin/env node
// Sync tweakcn community themes into the local catalog.
//
// Usage:
//   pnpm themes:sync
//
// Reads `scripts/theme-ids.txt`, fetches each theme via tweakcn's public
// registry endpoint (https://tweakcn.com/r/themes/{id}), and writes
// `src/lib/themes/tweakcn-themes.generated.ts` — a TS file that exports
// `GENERATED_TWEAKCN_THEMES: Record<string, Theme>` matching the existing
// `Theme` shape in `tweakcn-themes.ts`.
//
// Design choices:
//   - Plain Node ESM (no TS, no extra deps) so it runs with `node scripts/…`
//   - Fetches concurrently with a small cap so we're polite + finish in seconds
//   - Survives individual failures: missing/invalid IDs are reported but
//     don't abort the run
//   - Merging with the hand-curated catalog happens in `lib/themes/index.ts`
//     — this script never touches that file

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REGISTRY_URL = 'https://tweakcn.com/r/themes';
const CONCURRENCY = 8;
const CUID_RE = /^cm[a-z0-9]{20,30}$/;

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const IDS_FILE = resolve(REPO_ROOT, 'scripts/theme-ids.txt');
const OUT_FILE = resolve(REPO_ROOT, 'src/lib/themes/tweakcn-themes.generated.ts');

/** @returns {Promise<string[]>} cleaned, deduped, validated IDs */
async function readIdList() {
  let raw;
  try {
    raw = await readFile(IDS_FILE, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      console.error(`✖ ${IDS_FILE} not found. Create it with one theme id per line.`);
      process.exit(1);
    }
    throw err;
  }

  const lines = raw.split(/\r?\n/);
  const seen = new Set();
  const valid = [];
  const invalid = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    // Strip inline comments — anything from a `#` (preceded by whitespace) onward.
    const idOnly = trimmed.split(/\s+#/)[0].trim();
    if (!idOnly || seen.has(idOnly)) continue;
    seen.add(idOnly);
    if (CUID_RE.test(idOnly)) valid.push(idOnly);
    else invalid.push(idOnly);
  }

  if (invalid.length) {
    console.warn(`⚠ ${invalid.length} line(s) don't look like a tweakcn id (cm…) and were skipped:`);
    for (const x of invalid) console.warn(`   ${x}`);
  }
  return valid;
}

/** Convert a snake-case or dash-case key to a safe TS object key (quoted). */
function tsKey(k) {
  return `'${k.replace(/'/g, "\\'")}'`;
}

/**
 * Stringify a flat string→string record as a TS object literal.
 * Keeps deterministic key order (alphabetical) for stable diffs.
 */
function stringifyVarMap(obj) {
  const keys = Object.keys(obj).sort();
  if (keys.length === 0) return '{}';
  const lines = keys.map((k) => `      ${tsKey(k)}: ${JSON.stringify(obj[k])},`);
  return `{\n${lines.join('\n')}\n    }`;
}

/**
 * Fetch one theme from tweakcn's public registry endpoint.
 * Returns null on any failure (logs the reason).
 */
async function fetchTheme(id) {
  const url = `${REGISTRY_URL}/${encodeURIComponent(id)}`;
  let res;
  try {
    res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'nexvert-theme-sync/1.0' } });
  } catch (err) {
    console.warn(`  ✖ ${id}  network error: ${err && err.message ? err.message : err}`);
    return null;
  }
  if (!res.ok) {
    console.warn(`  ✖ ${id}  HTTP ${res.status}`);
    return null;
  }
  let json;
  try {
    json = await res.json();
  } catch (err) {
    console.warn(`  ✖ ${id}  non-JSON response`);
    return null;
  }
  if (!json || typeof json !== 'object' || !json.cssVars) {
    console.warn(`  ✖ ${id}  unexpected shape (missing cssVars)`);
    return null;
  }
  return json;
}

/**
 * Transform a tweakcn registry item into our local `Theme` shape.
 *   { id, name, colors: {primary,secondary,accent,muted}, cssVars: {theme,light,dark} }
 *
 * `colors` is derived from the light variant for the 4-swatch preview.
 */
function transform(id, raw) {
  const cssVars = raw.cssVars || {};
  const theme = cssVars.theme || {};
  const light = cssVars.light || {};
  const dark = cssVars.dark || {};

  const colors = {
    primary: String(light.primary ?? 'oklch(0.55 0.18 250)'),
    secondary: String(light.secondary ?? 'oklch(0.96 0.005 250)'),
    accent: String(light.accent ?? 'oklch(0.92 0.04 250)'),
    muted: String(light.muted ?? 'oklch(0.96 0.003 250)'),
  };

  return {
    id,
    name: typeof raw.name === 'string' && raw.name.length > 0 ? raw.name : id,
    colors,
    cssVars: { theme, light, dark },
  };
}

/** Run `worker(item)` for each `items[i]`, no more than `limit` at a time. */
async function runWithConcurrency(items, limit, worker) {
  const out = new Array(items.length);
  let cursor = 0;
  async function spawn() {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      out[i] = await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, spawn));
  return out;
}

function emitGeneratedTs(themes) {
  const header = [
    '// AUTO-GENERATED by scripts/sync-tweakcn-themes.mjs — do not edit by hand.',
    '// Run `pnpm themes:sync` after editing scripts/theme-ids.txt to refresh.',
    '//',
    '// Themes published by tweakcn (https://tweakcn.com) and fetched via their',
    '// public registry endpoint /r/themes/{id}. Each theme is a shadcn registry',
    "// item shape with cssVars.theme/light/dark.",
    '',
    "import type { Theme } from './tweakcn-themes';",
    '',
    `export const GENERATED_TWEAKCN_THEMES: Record<string, Theme> = {`,
  ].join('\n');

  // Sort entries by id for deterministic file output.
  const entries = themes
    .filter((t) => t)
    .sort((a, b) => a.id.localeCompare(b.id));

  const body = entries
    .map((t) => {
      const colors = [
        `    primary: ${JSON.stringify(t.colors.primary)}`,
        `    secondary: ${JSON.stringify(t.colors.secondary)}`,
        `    accent: ${JSON.stringify(t.colors.accent)}`,
        `    muted: ${JSON.stringify(t.colors.muted)}`,
      ].join(',\n');
      return [
        `  ${tsKey(t.id)}: {`,
        `    id: ${JSON.stringify(t.id)},`,
        `    name: ${JSON.stringify(t.name)},`,
        `    colors: {`,
        colors,
        `    },`,
        `    cssVars: {`,
        `      theme: ${stringifyVarMap(t.cssVars.theme)},`,
        `      light: ${stringifyVarMap(t.cssVars.light)},`,
        `      dark: ${stringifyVarMap(t.cssVars.dark)},`,
        `    },`,
        `  },`,
      ].join('\n');
    })
    .join('\n');

  const footer = '\n};\n';
  return `${header}\n${body}${footer}`;
}

async function main() {
  const ids = await readIdList();
  if (ids.length === 0) {
    console.log('ℹ scripts/theme-ids.txt is empty. Add tweakcn cuids (cm…) one per line, then re-run.');
    // Still write an empty generated file so consumers don't break.
    await writeFile(OUT_FILE, emitGeneratedTs([]), 'utf8');
    console.log(`✓ wrote empty ${OUT_FILE.replace(REPO_ROOT + '/', '')}`);
    return;
  }

  console.log(`→ fetching ${ids.length} theme(s) at concurrency ${CONCURRENCY}…`);
  const start = Date.now();
  const fetched = await runWithConcurrency(ids, CONCURRENCY, async (id) => {
    const raw = await fetchTheme(id);
    if (!raw) return null;
    const t = transform(id, raw);
    console.log(`  ✓ ${id.padEnd(28)}  ${t.name}`);
    return t;
  });

  const ok = fetched.filter(Boolean);
  const failed = fetched.length - ok.length;
  await writeFile(OUT_FILE, emitGeneratedTs(ok), 'utf8');

  const dt = ((Date.now() - start) / 1000).toFixed(1);
  console.log('');
  console.log(`✓ wrote ${ok.length} theme(s) to ${OUT_FILE.replace(REPO_ROOT + '/', '')} (${dt}s)`);
  if (failed > 0) console.log(`⚠ ${failed} id(s) failed — see warnings above`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
