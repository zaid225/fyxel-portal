// Guard: the app uses i18next-icu (single-brace `{var}` ICU syntax). A locale
// value written with i18next-style double-brace `{{var}}` NEVER interpolates —
// it renders the literal `{{var}}` to users (verified: ICU disables native
// `{{}}` interpolation). This test fails if any locale string uses `{{var}}`.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const LOCALES_DIR = resolve(__dirname, '../../../public/locales');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.json') ? [p] : [];
  });
}

/** Recursively collect every string value with its dotted path. */
function collectStrings(obj: unknown, path: string, out: { path: string; value: string }[]) {
  if (typeof obj === 'string') out.push({ path, value: obj });
  else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) collectStrings(v, path ? `${path}.${k}` : k, out);
  }
}

const DOUBLE_BRACE = /\{\{\s*[A-Za-z0-9_]+\s*\}\}/;

describe('locale strings use ICU single-brace interpolation (no {{var}})', () => {
  const files = walk(LOCALES_DIR);

  it('finds locale files to scan', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(`${file.replace(LOCALES_DIR + '/', '')} has no double-brace {{var}} interpolation`, () => {
      const json = JSON.parse(readFileSync(file, 'utf8'));
      const strings: { path: string; value: string }[] = [];
      collectStrings(json, '', strings);
      const offenders = strings.filter((s) => DOUBLE_BRACE.test(s.value)).map((s) => `${s.path}: ${s.value}`);
      expect(offenders, `double-brace keys (use ICU {var} instead):\n${offenders.join('\n')}`).toEqual([]);
    });
  }
});
