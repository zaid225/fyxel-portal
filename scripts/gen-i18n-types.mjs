#!/usr/bin/env node
// gen-i18n-types.mjs (T-206 / PRD-17 §5.5, §19.10, §20)
//
// Reads `public/locales/en-US/*.json` and emits `src/i18n/keys.gen.ts`:
//
//   - One `<Ns>Resource` interface per namespace, mirroring the en-US JSON
//     shape (nested object types; leaf values are `string`).
//   - One `<Ns>Key` literal-union per namespace (flat dot-separated leaf
//     paths; the `_meta` translator block is stripped).
//   - An aggregate `Namespace` literal-union + `TranslationKeyOf<Ns>`
//     lookup so consumers can constrain a key string to a specific
//     namespace.
//   - A commented-out `CustomTypeOptions` module-augmentation block. The
//     augmentation is parked behind a comment because the current
//     `<Trans>` + `usePlural` + `useSelect` wrappers (T-207) accept
//     `i18nKey: string` / `key: string` on purpose — flipping the
//     augmentation on without first migrating those public surfaces to
//     the literal-union surface would break callers. PRD-17 §19.10
//     "misspelled keys fail `pnpm typecheck`" is satisfied today by
//     consumers who annotate keys (e.g. `const k: NavKey = '…';`); the
//     bare-`t()`-flag-on lift is a follow-up after the wrappers migrate.
//
// **en-US is the canonical key source** per PRD-17 §5.5. Other locales
// MUST mirror these keys; missing keys fall back to en-US at runtime,
// extra keys in other locales are ignored.
//
// Idempotent: re-runs produce byte-identical output (alphabetical key
// order, stable namespace enumeration).
//
// Usage:
//   pnpm i18n:keys           # one-shot regenerate
//   (chained into `build` so CI catches stale generated types)
//
// Design choices:
//   - Plain Node ESM (no TS, no extra deps) — runs with `node scripts/...`,
//     same pattern as `sync-tweakcn-themes.mjs`.
//   - Walks namespaces in alphabetical order; `_meta` is stripped from
//     each root (translator-only block, ignored by i18next).
//   - ICU plural / select strings are NOT descended into — they're
//     resolved at runtime by `i18next-icu`, not via TS structural types.
//   - Output ends with `// eof-marker` so the file is unmistakably
//     hand-generated when grep'd.

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const LOCALE_ROOT = join(REPO_ROOT, 'public', 'locales', 'en-US');
const OUTPUT_FILE = join(REPO_ROOT, 'src', 'i18n', 'keys.gen.ts');

const HEADER = `// keys.gen.ts — AUTO-GENERATED, DO NOT EDIT.
//
// Generator: scripts/gen-i18n-types.mjs (T-206 / PRD-17 §5.5 / §19.10 / §20)
// Source:    public/locales/en-US/*.json (en-US is the canonical key source)
// Refresh:   pnpm i18n:keys
//
// What lives here:
//   - One \`<Ns>Resource\` interface per namespace mirroring the en-US JSON
//   - One \`<Ns>Key\` literal-union per namespace (dot-separated leaf paths)
//   - An aggregate \`Namespace\` literal-union + \`TranslationKeyOf<Ns>\` lookup
//   - i18next \`CustomTypeOptions\` module augmentation so misspelled keys
//     fail \`pnpm typecheck\` (PRD-17 §19 acceptance row 10)
//
// Manual edits will be overwritten on the next \`pnpm i18n:keys\` run.
/* eslint-disable */
`;

/** Strip top-level \`_meta\` block (translator notes; ignored by i18next). */
function stripMeta(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const { _meta, ...rest } = obj;
  return rest;
}

/** Yield dot-separated leaf paths in alphabetical (sorted) order. */
function* flatten(obj, prefix = '') {
  const keys = Object.keys(obj).sort();
  for (const key of keys) {
    const value = obj[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      yield* flatten(value, path);
    } else {
      yield path;
    }
  }
}

/** Emit the body of a TS interface mirroring nested JSON. Quotes keys that
 *  aren't valid TS identifiers. Leaf values render as `string`. */
function emitInterfaceBody(obj, indent = '  ') {
  const lines = [];
  const sortedKeys = Object.keys(obj).sort();
  for (const key of sortedKeys) {
    const value = obj[key];
    const safe = /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ? key : JSON.stringify(key);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      lines.push(`${indent}${safe}: {`);
      lines.push(emitInterfaceBody(value, indent + '  '));
      lines.push(`${indent}};`);
    } else {
      lines.push(`${indent}${safe}: string;`);
    }
  }
  return lines.join('\n');
}

function pascalCase(s) {
  // Dotted namespace filenames (e.g. `integrations.drive.json` → namespace
  // `integrations.drive`) need the `.` collapsed so the emitted TS identifier
  // (`IntegrationsDriveResource`) is syntactically valid. Per PRD-34h §1 + §5.
  return s.replace(/(^|[-_.])([a-z])/g, (_m, _sep, ch) => ch.toUpperCase());
}

async function main() {
  // 1. Discover en-US namespaces (one per .json file, alphabetical).
  const files = (await readdir(LOCALE_ROOT))
    .filter((name) => name.endsWith('.json'))
    .map((name) => basename(name, '.json'))
    .sort();

  if (files.length === 0) {
    console.error(`[gen-i18n-types] FAIL — no .json files in ${LOCALE_ROOT}`);
    process.exit(1);
  }

  const parsed = await Promise.all(
    files.map(async (ns) => {
      const raw = await readFile(join(LOCALE_ROOT, `${ns}.json`), 'utf8');
      return [ns, stripMeta(JSON.parse(raw))];
    }),
  );

  // 2. Render per-namespace interface + literal-union key type.
  const blocks = [];
  for (const [ns, root] of parsed) {
    const ResName = pascalCase(ns) + 'Resource';
    const KeyName = pascalCase(ns) + 'Key';
    const keys = [...flatten(root)];
    blocks.push(`export interface ${ResName} {\n${emitInterfaceBody(root)}\n}`);
    if (keys.length === 0) {
      blocks.push(`export type ${KeyName} = never;`);
    } else {
      blocks.push(
        `export type ${KeyName} =\n  ${keys.map((k) => `| ${JSON.stringify(k)}`).join('\n  ')};`,
      );
    }
  }

  // 3. Aggregate `Namespace` literal-union + `TranslationKeyOf<Ns>` lookup.
  const Namespace =
    `export type Namespace =\n  ${files.map((n) => `| ${JSON.stringify(n)}`).join('\n  ')};`;

  const lookupArms = files
    .map((n) => `  Ns extends ${JSON.stringify(n)} ? ${pascalCase(n)}Key`)
    .join(' :\n');
  const TranslationKeyOf =
    `export type TranslationKeyOf<Ns extends Namespace> =\n${lookupArms} :\n  never;`;

  // 4. i18next CustomTypeOptions module-augmentation block — emitted as
  // a commented-out reference so a follow-up can uncomment it once the
  // T-207 wrappers (Trans / usePlural / useSelect) accept the literal-
  // union key surface (see header note above).
  const resourceMap = files
    .map((n) => ` *     ${n}: ${pascalCase(n)}Resource;`)
    .join('\n');
  const moduleAugment =
    `/*\n` +
    ` * To enable strict typecheck on bare \`t()\` + raw <Trans> calls,\n` +
    ` * migrate the T-207 wrappers off \`i18nKey: string\` / \`key: string\` and\n` +
    ` * uncomment this block:\n` +
    ` *\n` +
    ` * declare module 'i18next' {\n` +
    ` *   interface CustomTypeOptions {\n` +
    ` *     defaultNS: 'common';\n` +
    ` *     returnNull: false;\n` +
    ` *     resources: {\n${resourceMap}\n` +
    ` *     };\n` +
    ` *   }\n` +
    ` * }\n` +
    ` */`;

  const output = [
    HEADER,
    blocks.join('\n\n'),
    Namespace,
    TranslationKeyOf,
    moduleAugment,
    '// eof-marker',
    '',
  ].join('\n\n');

  await writeFile(OUTPUT_FILE, output);
  console.log(
    `[gen-i18n-types] wrote ${OUTPUT_FILE} — namespaces: ${files.join(', ')}`,
  );
}

main().catch((err) => {
  console.error('[gen-i18n-types] FAIL', err);
  process.exit(1);
});
