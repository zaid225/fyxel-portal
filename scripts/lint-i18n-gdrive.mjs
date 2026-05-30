#!/usr/bin/env node
// lint-i18n-gdrive.mjs (T-GDRIVE-82 / PRD-34h §7)
//
// Three CI lint rules for the Google Drive i18n namespace
// (`integrations.drive`) — runs against the per-locale JSON files in
// `public/locales/<lng>/integrations.drive.json` plus the consumer source
// in `src/**/*.{ts,tsx}`.
//
//   1. `--check parity`   — Every key in en-US MUST exist in es-ES and
//                           hi-IN. Missing keys fail the check. Extra keys
//                           in non-en locales are reported as warnings
//                           (i18next ignores them at runtime). BLOCKING.
//
//   2. `--check icu`      — Every leaf value containing `{` or `}` MUST
//                           parse as a structurally-valid ICU
//                           MessageFormat string. Catches dropped braces,
//                           malformed plural/select forms, missing `other`
//                           arm, unbalanced apostrophe-escapes. BLOCKING.
//
//   3. `--check unused`   — Every leaf key in en-US MUST be referenced via
//                           `t('integrations.drive:KEY')`,
//                           `t('integrations.drive.KEY')` (legacy dot
//                           form), or a `<Trans i18nKey="integrations.drive:KEY">`
//                           somewhere in `src/`. Orphan keys are
//                           reported. WARNING ONLY — never fails the
//                           build. PRD §7.3 reserves this as a
//                           PR-comment soft signal because Drive UI
//                           surfaces (PRD-34a/b/c/e/g) ship after the
//                           translation keys land.
//
//   --check all (default) — Runs all three checks in order. Exit code is
//                           non-zero iff parity OR icu produced findings.
//
// Implementation notes:
//   - Pure Node ESM, zero runtime deps (matches `gen-i18n-types.mjs`).
//   - `_meta` blocks (both inline `_meta` keys and standalone
//     `<ns>._meta.json` files) are stripped before parity / ICU checks —
//     they carry translator-workflow metadata, not display copy.
//   - ICU validator is hand-rolled — covers the typo classes called out
//     in PRD §7.2 without pulling `intl-messageformat` (which is hoisted
//     in portal but not always in admin, per pnpm peer-dep policy).
//
// Usage (from `nexvert-portal/`):
//   pnpm lint:i18n:gdrive            # parity
//   pnpm lint:i18n:gdrive:icu        # ICU integrity
//   pnpm lint:i18n:gdrive:unused     # orphan-key scan (warn only)
//   node scripts/lint-i18n-gdrive.mjs --check all  # everything

import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const LOCALE_ROOT = join(REPO_ROOT, 'public', 'locales');
const SRC_ROOT = join(REPO_ROOT, 'src');
const NAMESPACE = 'integrations.drive';
const BASE_LOCALE = 'en-US';
const STUB_LOCALES = ['es-ES', 'hi-IN'];

const args = process.argv.slice(2);
function arg(name, fallback) {
  const idx = args.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return fallback;
}
const CHECK = arg('check', 'all');

/* ------------------------------------------------------------------ */
/* Locale JSON loaders                                                 */
/* ------------------------------------------------------------------ */

function stripMeta(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const { _meta, ...rest } = obj;
  return rest;
}

async function loadLocale(locale) {
  const path = join(LOCALE_ROOT, locale, `${NAMESPACE}.json`);
  const raw = await readFile(path, 'utf8');
  return { path, root: stripMeta(JSON.parse(raw)) };
}

function* flatten(obj, prefix = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) yield [prefix, obj];
    return;
  }
  const keys = Object.keys(obj).sort();
  for (const key of keys) {
    const value = obj[key];
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      yield* flatten(value, path);
    } else {
      yield [path, value];
    }
  }
}

/* ------------------------------------------------------------------ */
/* 1. Parity check                                                     */
/* ------------------------------------------------------------------ */

async function checkParity() {
  const base = await loadLocale(BASE_LOCALE);
  const baseKeys = new Set([...flatten(base.root)].map(([k]) => k));

  const errors = [];
  const warnings = [];

  for (const locale of STUB_LOCALES) {
    let stub;
    try {
      stub = await loadLocale(locale);
    } catch (e) {
      errors.push(`[parity] ${locale}: cannot load — ${e.message}`);
      continue;
    }
    const stubKeys = new Set([...flatten(stub.root)].map(([k]) => k));

    const missing = [...baseKeys].filter((k) => !stubKeys.has(k));
    const extra = [...stubKeys].filter((k) => !baseKeys.has(k));

    if (missing.length > 0) {
      errors.push(
        `[parity] ${locale}/${NAMESPACE}.json missing ${missing.length} key(s) vs ${BASE_LOCALE}:\n  - ${missing.slice(0, 20).join('\n  - ')}${missing.length > 20 ? `\n  - … +${missing.length - 20} more` : ''}`,
      );
    }
    if (extra.length > 0) {
      warnings.push(
        `[parity] ${locale}/${NAMESPACE}.json has ${extra.length} extra key(s) not in ${BASE_LOCALE} (ignored at runtime):\n  - ${extra.slice(0, 20).join('\n  - ')}${extra.length > 20 ? `\n  - … +${extra.length - 20} more` : ''}`,
      );
    }
  }

  for (const w of warnings) console.warn(w);
  for (const e of errors) console.error(e);

  if (errors.length === 0) {
    console.log(
      `[parity] OK — ${baseKeys.size} key(s) in ${BASE_LOCALE}/${NAMESPACE} mirrored in ${STUB_LOCALES.join(' + ')}`,
    );
  }
  return errors.length;
}

/* ------------------------------------------------------------------ */
/* 2. ICU integrity check                                              */
/* ------------------------------------------------------------------ */

/**
 * Validate an ICU MessageFormat string structurally.
 *
 * Catches the typo classes called out in PRD-34h §7.2:
 *   - Dropped closing brace (`{count`).
 *   - Extra closing brace (`count}`).
 *   - Plural / select form missing the mandatory `other` arm.
 *   - Plural / select form with unbalanced inner brace groups.
 *   - Apostrophe-escape that's opened but never closed.
 *
 * Walks the string with a brace-depth counter. Inside a `, plural,` or
 * `, select,` argument, records which arm keywords appear and asserts
 * `other` is present (CLDR strictness — i18next-icu would otherwise
 * crash at render time).
 */
function validateICU(message) {
  if (typeof message !== 'string') {
    return { ok: true };
  }
  if (!message.includes('{') && !message.includes('}')) {
    return { ok: true };
  }

  const issues = [];
  let depth = 0;
  let i = 0;
  // Stack records the start position + kind of each open brace group.
  // kind: 'plain' | 'plural' | 'select' | 'selectordinal'
  const stack = [];
  let inApostropheEscape = false;

  while (i < message.length) {
    const ch = message[i];

    // ICU apostrophe-escape: '' is a literal apostrophe; 'text'
    // disables ICU parsing inside. Doubled apostrophe ('') is always
    // literal. A bare lone apostrophe before { or } toggles escape.
    if (ch === "'") {
      if (message[i + 1] === "'") {
        i += 2;
        continue;
      }
      // Look-ahead — does this `'` precede a brace or syntax char?
      const next = message[i + 1];
      if (next === '{' || next === '}' || next === '#' || inApostropheEscape) {
        inApostropheEscape = !inApostropheEscape;
      }
      i += 1;
      continue;
    }

    if (inApostropheEscape) {
      i += 1;
      continue;
    }

    if (ch === '{') {
      depth += 1;
      // Look ahead to detect plural/select. Pattern:
      //   {VAR, plural, ...}
      //   {VAR, select, ...}
      //   {VAR, selectordinal, ...}
      // The variable name is `[A-Za-z_][A-Za-z0-9_]*` followed by an
      // optional `, plural,` / `, select,` / `, selectordinal,`.
      const slice = message.slice(i + 1);
      const m = slice.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*,\s*(plural|select|selectordinal)\s*,/);
      if (m) {
        stack.push({ kind: m[2], pos: i, varName: m[1], arms: new Set() });
      } else {
        stack.push({ kind: 'plain', pos: i });
      }
      i += 1;
      continue;
    }

    if (ch === '}') {
      if (depth === 0) {
        issues.push(`Unbalanced '}' at position ${i}`);
      } else {
        const top = stack.pop();
        if (top && (top.kind === 'plural' || top.kind === 'select' || top.kind === 'selectordinal')) {
          if (!top.arms.has('other')) {
            issues.push(
              `'${top.kind}' on \`${top.varName}\` is missing the required 'other' arm`,
            );
          }
        }
        depth -= 1;
      }
      i += 1;
      continue;
    }

    // Inside a plural/select node, scan for arm keywords. An arm is
    // `=N{...}` or `keyword {...}` at the current depth.
    if (stack.length > 0) {
      const top = stack[stack.length - 1];
      if (top.kind === 'plural' || top.kind === 'select' || top.kind === 'selectordinal') {
        const rest = message.slice(i);
        // Match the arm keyword that immediately precedes a `{`. Allowed:
        //   `=<integer>` (plural / selectordinal)
        //   identifier (`zero`, `one`, `two`, `few`, `many`, `other`,
        //   `male`, `female`, brand-specific select cases, etc.)
        const armMatch = rest.match(/^\s*(=\d+|[A-Za-z_][A-Za-z0-9_]*)\s*\{/);
        if (armMatch) {
          top.arms.add(armMatch[1].startsWith('=') ? armMatch[1] : armMatch[1]);
          i += armMatch[0].length - 1; // leave `i` at the `{` for the next loop tick
          continue;
        }
      }
    }

    i += 1;
  }

  if (depth !== 0) {
    issues.push(`Unbalanced braces — final depth ${depth} (expected 0)`);
  }
  if (inApostropheEscape) {
    issues.push(`Apostrophe-escape opened but never closed`);
  }

  return { ok: issues.length === 0, issues };
}

async function checkICU() {
  const errors = [];
  let totalChecked = 0;

  for (const locale of [BASE_LOCALE, ...STUB_LOCALES]) {
    let loaded;
    try {
      loaded = await loadLocale(locale);
    } catch (e) {
      errors.push(`[icu] ${locale}: cannot load — ${e.message}`);
      continue;
    }
    const leaves = [...flatten(loaded.root)];
    for (const [key, value] of leaves) {
      totalChecked += 1;
      const v = validateICU(value);
      if (!v.ok) {
        for (const issue of v.issues) {
          errors.push(`[icu] ${locale}/${NAMESPACE}:${key} — ${issue}\n        value: ${JSON.stringify(value)}`);
        }
      }
    }
  }

  for (const e of errors) console.error(e);

  if (errors.length === 0) {
    console.log(`[icu] OK — ${totalChecked} value(s) across 3 locale(s) parse as valid ICU`);
  }
  return errors.length;
}

/* ------------------------------------------------------------------ */
/* 3. Unused-key (orphan) scan                                         */
/* ------------------------------------------------------------------ */

async function* walkSrc(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    const full = join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'node_modules' || ent.name === 'dist') continue;
      yield* walkSrc(full);
    } else if (
      ent.isFile() &&
      (ent.name.endsWith('.ts') || ent.name.endsWith('.tsx'))
    ) {
      yield full;
    }
  }
}

async function checkUnused() {
  const base = await loadLocale(BASE_LOCALE);
  const baseKeys = new Set([...flatten(base.root)].map(([k]) => k));

  // Patterns matched against source text:
  //   t('integrations.drive:key.path', ...)
  //   t("integrations.drive:key.path", ...)
  //   t('integrations.drive.key.path', ...)   ← legacy dot form
  //   <Trans i18nKey="integrations.drive:key.path" ...>
  //   <Trans i18nKey="integrations.drive.key.path" ...>
  //   useTranslation('integrations.drive') + t('key.path')   ← second case
  //
  // For the bound-namespace case, we conservatively assume every t()
  // call inside a file that calls `useTranslation('integrations.drive')`
  // could reference any key, and treat that file as "uses the whole
  // namespace" (i.e. we don't try to dead-letter individual keys when
  // the namespace was bound — too fragile).
  const colonRe = new RegExp(`['"\`]${NAMESPACE.replace(/\./g, '\\.')}:([A-Za-z0-9_.]+)['"\`]`, 'g');
  const dotRe = new RegExp(`['"\`]${NAMESPACE.replace(/\./g, '\\.')}\\.([A-Za-z0-9_.]+)['"\`]`, 'g');
  const bindRe = new RegExp(`useTranslation\\(\\s*['"\`]${NAMESPACE.replace(/\./g, '\\.')}['"\`]`);

  const referenced = new Set();
  let filesBindingNamespace = 0;

  for await (const file of walkSrc(SRC_ROOT)) {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    if (bindRe.test(text)) {
      filesBindingNamespace += 1;
      // Conservative — every key may be used. Mark all keys.
      for (const k of baseKeys) referenced.add(k);
    }
    for (const m of text.matchAll(colonRe)) referenced.add(m[1]);
    for (const m of text.matchAll(dotRe)) referenced.add(m[1]);
  }

  const orphans = [...baseKeys].filter((k) => !referenced.has(k)).sort();

  if (orphans.length === 0) {
    console.log(
      `[unused] OK — every key in ${BASE_LOCALE}/${NAMESPACE} is referenced (binding files: ${filesBindingNamespace})`,
    );
  } else {
    console.warn(
      `[unused] WARNING — ${orphans.length} of ${baseKeys.size} key(s) in ${BASE_LOCALE}/${NAMESPACE} are not referenced anywhere in src/ (binding files: ${filesBindingNamespace}). This is informational — Drive UI surfaces (PRD-34a/b/c/e/g) land after the keys.`,
    );
    for (const k of orphans.slice(0, 30)) console.warn(`  - ${k}`);
    if (orphans.length > 30) console.warn(`  - … +${orphans.length - 30} more`);
  }
  // Always returns 0 — warning only, per PRD §7.3.
  return 0;
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

async function main() {
  let failures = 0;
  if (CHECK === 'parity' || CHECK === 'all') {
    failures += await checkParity();
  }
  if (CHECK === 'icu' || CHECK === 'all') {
    failures += await checkICU();
  }
  if (CHECK === 'unused' || CHECK === 'all') {
    await checkUnused();
  }
  if (failures > 0) {
    console.error(`\n[lint:i18n:gdrive] FAIL — ${failures} blocking issue(s)`);
    process.exit(1);
  }
  console.log(`\n[lint:i18n:gdrive] PASS — namespace: ${NAMESPACE}`);
}

main().catch((err) => {
  console.error('[lint:i18n:gdrive] CRASH', err);
  process.exit(2);
});
