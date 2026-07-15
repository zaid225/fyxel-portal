#!/usr/bin/env node
// gen-blog-theme-registry.mjs (blog-pillars P3-B)
//
// Builds the SHARED blog theme registry artifact consumed by BOTH:
//   (a) the portal theme picker (visual swatch previews, client-side)
//   (b) the fyxel-backend Worker (authoritative token baking at publish)
//
// Source of truth: the portal's already-vendored tweakcn catalog
// (`src/lib/themes/tweakcn-themes.ts` — curated + `tweakcn-themes.generated.ts`
// — generator-synced). We do NOT re-fetch tweakcn.com here: the registry is
// "build-time exported from the portal's tweakcn source" (blog-pillars §1), so
// re-deriving from the vendored catalog keeps a single source of truth and
// stays offline/deterministic.
//
// Output: the frozen P3 contract shape (IDs + name + light/dark token maps —
// the Worker bakes tokens from these ids; the portal previews them):
//   { version: 1, themes: [{ id, name, light: Record<token,string>,
//                            dark: Record<token,string> }] }
//   tokens = background, foreground, card, cardForeground, primary,
//     primaryForeground, secondary, secondaryForeground, muted, mutedForeground,
//     accent, accentForeground, border, radius, fontSans, fontSerif
//
// Writes TWO identical artifacts:
//   1. src/lib/themes/blog-theme-registry.json   (portal copy, imported by loader)
//   2. <SCRATCHPAD>/blog-theme-registry.json      (coordinator → Worker handoff)
//
// Design: plain Node ESM. TS catalogs are transpiled in-memory via the
// `typescript` package (type-only imports erased) and imported as data: URLs,
// so no temp files and no brittle regex parsing of the object literals.
//
// Usage:  node scripts/gen-blog-theme-registry.mjs [scratchpadDir]

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const CURATED = resolve(REPO_ROOT, 'src/lib/themes/tweakcn-themes.ts');
const GENERATED = resolve(REPO_ROOT, 'src/lib/themes/tweakcn-themes.generated.ts');
const OUT_PORTAL = resolve(REPO_ROOT, 'src/lib/themes/blog-theme-registry.json');
const SCRATCHPAD =
  process.argv[2] ??
  'C:/Users/zaida/AppData/Local/Temp/claude/e--projects-converter-documents/f09a52c5-bb22-49b8-a8c3-b8090e98de6f/scratchpad';
const OUT_SCRATCH = resolve(SCRATCHPAD, 'blog-theme-registry.json');

/** Transpile a TS catalog to JS and import it (type-only imports are erased). */
async function importCatalog(file) {
  const source = await readFile(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
    fileName: file,
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(outputText, 'utf8').toString('base64');
  return import(url);
}

/** Pick a token from the mode map, then the theme-level map, then a fallback. */
function pick(mode, theme, key, fallback) {
  const v = mode?.[key] ?? theme?.[key];
  return typeof v === 'string' && v.length > 0 ? v : fallback;
}

/** Convert one tweakcn Theme → the frozen 15-token registry token map. */
function toTokens(modeVars, themeVars) {
  return {
    background: pick(modeVars, themeVars, 'background', 'oklch(1 0 0)'),
    foreground: pick(modeVars, themeVars, 'foreground', 'oklch(0.145 0 0)'),
    card: pick(modeVars, themeVars, 'card', pick(modeVars, themeVars, 'background', 'oklch(1 0 0)')),
    cardForeground: pick(modeVars, themeVars, 'card-foreground', pick(modeVars, themeVars, 'foreground', 'oklch(0.145 0 0)')),
    primary: pick(modeVars, themeVars, 'primary', 'oklch(0.205 0 0)'),
    primaryForeground: pick(modeVars, themeVars, 'primary-foreground', 'oklch(0.985 0 0)'),
    secondary: pick(modeVars, themeVars, 'secondary', 'oklch(0.97 0 0)'),
    secondaryForeground: pick(modeVars, themeVars, 'secondary-foreground', 'oklch(0.205 0 0)'),
    muted: pick(modeVars, themeVars, 'muted', 'oklch(0.97 0 0)'),
    mutedForeground: pick(modeVars, themeVars, 'muted-foreground', 'oklch(0.556 0 0)'),
    accent: pick(modeVars, themeVars, 'accent', 'oklch(0.97 0 0)'),
    accentForeground: pick(modeVars, themeVars, 'accent-foreground', 'oklch(0.205 0 0)'),
    border: pick(modeVars, themeVars, 'border', 'oklch(0.922 0 0)'),
    radius: pick(modeVars, themeVars, 'radius', '0.5rem'),
    fontSans: pick(modeVars, themeVars, 'font-sans', 'ui-sans-serif, system-ui, sans-serif'),
    fontSerif: pick(modeVars, themeVars, 'font-serif', 'ui-serif, Georgia, serif'),
  };
}

function toEntry(theme) {
  const themeVars = theme?.cssVars?.theme ?? {};
  const light = theme?.cssVars?.light ?? {};
  const dark = theme?.cssVars?.dark ?? {};
  return {
    id: String(theme.id),
    name: String(theme.name ?? theme.id),
    light: toTokens(light, themeVars),
    dark: toTokens(dark, themeVars),
  };
}

async function main() {
  const [gen, cur] = await Promise.all([importCatalog(GENERATED), importCatalog(CURATED)]);
  const generated = gen.GENERATED_TWEAKCN_THEMES ?? {};
  const curated = cur.TWEAKCN_THEMES ?? {};

  // Match `lib/themes/index.ts` merge semantics: generated first, curated
  // WINS on id collision (hand-edits beat generator output).
  const merged = { ...generated, ...curated };

  const themes = Object.values(merged)
    .filter((t) => t && t.id && t.cssVars)
    .map(toEntry)
    // Stable, deterministic order (alphabetical by name, then id) so re-runs
    // are byte-identical and diffs stay readable.
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const registry = { version: 1, themes };
  const json = JSON.stringify(registry, null, 2) + '\n';

  await Promise.all([writeFile(OUT_PORTAL, json, 'utf8'), writeFile(OUT_SCRATCH, json, 'utf8')]);

  const generatedCount = Object.keys(generated).length;
  const curatedCount = Object.keys(curated).length;
  console.log(`✓ blog-theme-registry: ${themes.length} themes`);
  console.log(`  source: vendored tweakcn (${generatedCount} generated + ${curatedCount} curated, curated wins on collision)`);
  console.log(`  → ${OUT_PORTAL}`);
  console.log(`  → ${OUT_SCRATCH}`);
  if (themes.length < 200) {
    console.error(`✖ registry has ${themes.length} themes (< 200 target)`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('✖ gen-blog-theme-registry failed:', err);
  process.exit(1);
});
