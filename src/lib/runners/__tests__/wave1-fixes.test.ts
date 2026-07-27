// Regression tests for Wave-1 audit fixes (commit 8f2a92c). Each `it` pins a
// specific correctness bug found by the category-runner audit so it can't
// silently regress. Deterministic, timezone-independent assertions only.

import { describe, expect, it } from 'vitest';

import { run as codeRun } from '@/lib/runners/code-runner';
import { run as textRun } from '@/lib/runners/text-runner';
import { run as mathRun } from '@/lib/runners/math-runner';
import { run as colorRun } from '@/lib/runners/color-converter-runner';
import { run as jsonRun } from '@/lib/runners/json_data-runner';
import { run as timeRun } from '@/lib/runners/time-date-runner';
import { run as codeFmtRun } from '@/lib/runners/code-formatter';
import { run as fileConvRun } from '@/lib/runners/file-conversion-runner';
import { run as indiaRun } from '@/lib/runners/india-runner';
import { run as socialRun } from '@/lib/runners/social-media-runner';
import { run as svgRun } from '@/lib/runners/svg-client-runner';
import { run as seoRun } from '@/lib/runners/seo-runner';
import { run as netRun } from '@/lib/runners/networking-runner';
import { run as randRun } from '@/lib/runners/random-data';

async function out(p: Promise<any>): Promise<any> {
  const r = await p;
  expect(r.ok).toBe(true);
  return r.outputs;
}

describe('Wave-1 fixes — code', () => {
  it('chmod_calculator keeps the setuid bit (4755 → rwsr-xr-x)', async () => {
    const o = await out(codeRun({ toolId: 'code.chmod_calculator', inputs: { mode: '4755' } } as any));
    expect(o.symbolic).toBe('rwsr-xr-x');
    expect(o.setuid).toBe(true);
  });
  it('chmod_calculator sticky bit (1755 → rwxr-xr-t)', async () => {
    const o = await out(codeRun({ toolId: 'code.chmod_calculator', inputs: { mode: '1755' } } as any));
    expect(o.symbolic).toBe('rwxr-xr-t');
    expect(o.sticky).toBe(true);
  });
  it('regex_to_english distinguishes {2,} (at-least) from {2} (exact)', async () => {
    const atLeast = await out(codeRun({ toolId: 'code.regex_to_english', inputs: { regex: 'a{2,}' } } as any));
    const exact = await out(codeRun({ toolId: 'code.regex_to_english', inputs: { regex: 'a{2}' } } as any));
    expect(JSON.stringify(atLeast).toLowerCase()).toContain('or more');
    expect(JSON.stringify(exact).toLowerCase()).toContain('exactly 2');
  });
});

describe('Deep-tail — text bionic_reading non-Latin scripts', () => {
  it('bolds a Cyrillic word (not just Latin)', async () => {
    const o = await out(textRun({ toolId: 'text.bionic_reading', inputs: { text: 'Привет' } } as any));
    expect(o.html).toMatch(/<b>.+<\/b>/);
  });
});

describe('Tool-sweep 2026-07-24 — generators/india/networking fixes', () => {
  it('number_list primes rejects a huge absolute end instead of allocating a ~1GB sieve', async () => {
    const r = await randRun({
      toolId: 'generators.number_list_generator',
      inputs: { mode: 'primes', start: 999_900_000, end: 1_000_000_000 },
    } as any);
    expect(r.ok).toBe(false); // clean error, not a tab-killing allocation
  });
  it('number_list even mode with step=2 from an odd start still lists evens', async () => {
    const o = await out(randRun({
      toolId: 'generators.number_list_generator',
      inputs: { mode: 'even', start: 1, end: 10, step: 1 },
    } as any));
    expect(o.list).toEqual([2, 4, 6, 8, 10]);
    const strided = await out(randRun({
      toolId: 'generators.number_list_generator',
      inputs: { mode: 'even', start: 1, end: 10, step: 2 },
    } as any));
    expect(strided.list).toEqual([2, 6, 10]); // every 2nd match, never empty
  });
  it('vehicle_reg_parser rejects an unknown state code (ZZ01AB1234)', async () => {
    const o = await out(indiaRun({ toolId: 'india.vehicle_reg_parser', inputs: { plate: 'ZZ01AB1234' } } as any));
    expect(o.valid).toBe(false);
    const ok = await out(indiaRun({ toolId: 'india.vehicle_reg_parser', inputs: { plate: 'MH12AB1234' } } as any));
    expect(ok.valid).toBe(true);
  });
  it('ip_format_converter reports VALIDATION_FAILED (not HANDLER_THREW) on out-of-range octets', async () => {
    const r = await netRun({ toolId: 'networking.ip_format_converter', inputs: { ip: '999.999.999.999' } } as any);
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('Tool-sweep 2026-07-24 — age_calculator local-today default', () => {
  it('empty reference_date behaves exactly like an explicit local-today date', async () => {
    // The default "today" must be the user's LOCAL calendar date lifted into
    // UTC-field space (birth dates parse as UTC midnight). Pre-fix, a bare
    // new Date() read via getUTC* lagged a day behind in positive-offset
    // timezones (IST) until the offset passed.
    const now = new Date();
    const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const implicit = await out(timeRun({ toolId: 'time_date.age_calculator', inputs: { birth_date: '1990-05-15' } } as any));
    const explicit = await out(timeRun({ toolId: 'time_date.age_calculator', inputs: { birth_date: '1990-05-15', reference_date: localToday } } as any));
    expect(implicit.years).toBe(explicit.years);
    expect(implicit.months).toBe(explicit.months);
    expect(implicit.days).toBe(explicit.days);
  });
});

describe('Deep-tail — networking query_string unique_keys', () => {
  it('separates total pair count from unique-key count for repeated params', async () => {
    const o = await out(netRun({ toolId: 'networking.query_string_parser', inputs: { query: '?a=1&a=3&b=2' } } as any));
    expect(o.count).toBe(3);
    expect(o.unique_keys).toBe(2);
  });
});

describe('Wave-1 fixes — text', () => {
  it('find_replace regex mode substitutes $1/$2 backreferences', async () => {
    const o = await out(textRun({
      toolId: 'text.find_replace',
      inputs: { text: 'John Smith', find: '(\\w+) (\\w+)', replace: '$2 $1', regex: true },
    } as any));
    expect(o.result ?? o.text ?? o.output).toContain('Smith John');
  });
  it('number_to_words handles quadrillions (1e15)', async () => {
    const o = await out(textRun({ toolId: 'text.number_to_words_english', inputs: { number: 1e15 } } as any));
    expect(JSON.stringify(o).toLowerCase()).toContain('quadrillion');
  });
});

describe('Wave-1 fixes — math', () => {
  it('number_base_converter parses hex starting with 0B (0B5A → 2906)', async () => {
    const o = await out(mathRun({
      toolId: 'math.number_base_converter',
      inputs: { value: '0B5A', from: 'hex', to: 'decimal' },
    } as any));
    expect(o.decimal_value).toBe(2906);
    expect(o.value).toBe('2906');
  });
  it('number_base_converter rejects trailing garbage (12G in hex)', async () => {
    const r = await mathRun({
      toolId: 'math.number_base_converter',
      inputs: { value: '12G', from: 'hex', to: 'decimal' },
    } as any);
    expect(r.ok).toBe(false);
  });
});

describe('Wave-1 fixes — color', () => {
  it('color_palette monochromatic returns DISTINCT colors', async () => {
    const o = await out(colorRun({
      toolId: 'color.color_palette',
      inputs: { color: '#3366cc', scheme: 'monochromatic', count: 5 },
    } as any));
    const uniq = new Set(o.palette as string[]);
    expect(uniq.size).toBeGreaterThan(1);
  });
});

describe('Deep-tail — math matrix_toolkit input guards', () => {
  it('rejects a matrix with a non-numeric cell', async () => {
    const r = await mathRun({ toolId: 'math.matrix_toolkit', inputs: { op: 'transpose', a: '1 2\nx 4' } } as any);
    expect(r.ok).toBe(false);
  });
  it('rejects a ragged matrix (uneven row widths)', async () => {
    const r = await mathRun({ toolId: 'math.matrix_toolkit', inputs: { op: 'transpose', a: '1 2 3\n4 5' } } as any);
    expect(r.ok).toBe(false);
  });
});

describe('Deep-tail — color oklch/oklab input parsing', () => {
  it('round-trips a color through oklch back to (approx) the same hex', async () => {
    const fwd = await out(colorRun({ toolId: 'color.color_converter', inputs: { color: '#3366cc' } } as any));
    const okl = fwd.oklch as string;
    expect(okl.startsWith('oklch(')).toBe(true);
    const back = await out(colorRun({ toolId: 'color.color_converter', inputs: { color: okl } } as any));
    // Allow ±3/255 per channel for the OKLab round-trip rounding.
    const o = back.rgb_object as { r: number; g: number; b: number };
    expect(Math.abs(o.r - 0x33)).toBeLessThanOrEqual(3);
    expect(Math.abs(o.g - 0x66)).toBeLessThanOrEqual(3);
    expect(Math.abs(o.b - 0xcc)).toBeLessThanOrEqual(3);
  });
  it('parses oklab() input without throwing', async () => {
    const r = await colorRun({ toolId: 'color.color_converter', inputs: { color: 'oklab(70% 0.05 -0.1)' } } as any);
    expect(r.ok).toBe(true);
  });
});

describe('Wave-1 fixes — json-data', () => {
  it('json_to_xml wraps a top-level array under a single root', async () => {
    const o = await out(jsonRun({ toolId: 'json_data.json_to_xml', inputs: { text: '[1,2,3]' } } as any));
    // Exactly one <root> element, with repeated <item> children.
    expect((o.text.match(/<root>/g) ?? []).length).toBe(1);
    expect((o.text.match(/<item>/g) ?? []).length).toBe(3);
  });
  it('xml_to_json rejects malformed XML instead of faking success', async () => {
    const r = await jsonRun({ toolId: 'json_data.xml_to_json', inputs: { text: 'not xml at all' } } as any);
    expect(r.ok).toBe(false);
  });
});

describe('Wave-1 fixes — time-date', () => {
  it('cron_explain describes */15 as every 15 minutes (not garbled)', async () => {
    const o = await out(timeRun({ toolId: 'time_date.cron_explain', inputs: { expression: '*/15 * * * *' } } as any));
    expect(o.summary.toLowerCase()).toContain('every 15 minutes');
    expect(o.summary).not.toContain('*/15');
  });
});

describe('Wave-1 fixes — code-formatter CSS string protection', () => {
  it('css_minify does not rewrite content inside quoted strings', async () => {
    const o = await out(codeFmtRun({
      toolId: 'code.css_minify',
      inputs: { css: 'a[title="1 > 2"] { content: "5 > 3"; }' },
    } as any));
    expect(o.code).toContain('"1 > 2"');
    expect(o.code).toContain('"5 > 3"');
    expect(o.code).not.toContain('__CSSSTR');
  });
});

describe('Wave-2 fixes — malformed base64 classification', () => {
  it('xlsx_to_csv reports VALIDATION_FAILED (not a thrown handler error) on a corrupt upload', async () => {
    const r = await fileConvRun({
      toolId: 'file_conversion.xlsx_to_csv',
      // Not decodable base64 — a truncated/garbage data URL.
      inputs: { xlsx: 'data:application/vnd.ms-excel;base64,@@@not-base64@@@' },
    } as any);
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('Wave-3 YELLOW — india gst_validator embedded-PAN structure', () => {
  it('rejects a GSTIN whose embedded PAN has an invalid entity-type char', async () => {
    // PAN AADXS1234A — 4th char 'X' is not a recognized PAN entity code.
    const o = await out(indiaRun({ toolId: 'india.gst_validator', inputs: { gstin: '27AADXS1234A1Z5' } } as any));
    expect(o.valid).toBe(false);
    expect(String(o.reason)).toMatch(/PAN/);
  });
  it('reports the PAN entity type for a well-formed embedded PAN', async () => {
    // PAN AADCS1234A — 4th char 'C' = Company (checksum may still fail; we only
    // assert the entity type is decoded, not overall validity).
    const o = await out(indiaRun({ toolId: 'india.gst_validator', inputs: { gstin: '27AADCS1234A1Z5' } } as any));
    expect(o.pan_entity_type).toBe('Company');
  });
});

describe('Wave-3 YELLOW — social fancy_text circled digits', () => {
  it('maps 0 → ⓪ and 1 → ① in the circled style (no off-by-one)', async () => {
    const o = await out(socialRun({ toolId: 'social_media.fancy_text_generator', inputs: { text: '012' } } as any));
    const circled = (o.variants as Array<{ id: string; text: string }>).find((v) => v.id === 'circled');
    expect(circled?.text).toBe('⓪①②');
  });
});

describe('Export sweep — file-conversion + json fixes', () => {
  it('csv_to_xlsx produces a NON-empty workbook (ArrayBuffer bug)', async () => {
    const o = await out(fileConvRun({ toolId: 'file_conversion.csv_to_xlsx', inputs: { csv: 'a,b\n1,2\n3,4' } } as any));
    expect(o.byte_size).toBeGreaterThan(0);
    // data URL must carry real base64 bytes, not `...base64,` with nothing after.
    expect(String(o.data_url).split('base64,')[1]?.length ?? 0).toBeGreaterThan(20);
  });
  it('json_to_csv emits a value column for a primitive array (not blank lines)', async () => {
    const o = await out(jsonRun({ toolId: 'json_data.json_to_csv', inputs: { json: '["a","b","c"]' } } as any));
    expect(o.columns).toEqual(['value']);
    expect(o.text).toContain('value');
    expect(o.text).toMatch(/\ba\b/);
  });
  it('json_to_markdown reports VALIDATION_FAILED (not HANDLER_THREW) on bad JSON', async () => {
    const r = await fileConvRun({ toolId: 'file_conversion.json_to_markdown', inputs: { json: '{' } } as any);
    expect(r.ok).toBe(false);
    expect(r.errorCode).toBe('VALIDATION_FAILED');
  });
  it('csv_to_json disambiguates duplicate headers instead of dropping columns', async () => {
    const o = await out(jsonRun({ toolId: 'json_data.csv_to_json', inputs: { csv: 'a,a,b\n1,2,3' } } as any));
    expect(o.json).toEqual([{ a: '1', a_2: '2', b: '3' }]);
  });
});

describe('Backlog batch — sql/xml/csv converters', () => {
  it('sql_to_json keeps rows whose quoted values contain ; and )', async () => {
    const sql = "INSERT INTO users (id, note) VALUES (1, 'Hello; (World)');";
    const o = await out(fileConvRun({ toolId: 'file_conversion.sql_to_json', inputs: { sql } } as any));
    expect(o.row_count).toBe(1);
    expect(JSON.parse(o.json as string)[0]).toEqual({ id: 1, note: 'Hello; (World)' });
  });
  it('xml_to_yaml preserves attributes', async () => {
    const o = await out(fileConvRun({ toolId: 'file_conversion.xml_to_yaml', inputs: { xml: '<config env="production"><name>Fyxel</name></config>' } } as any));
    expect(String(o.yaml ?? o.output)).toContain('production');
  });
  it('csv_to_sql pads/truncates ragged rows to the header width', async () => {
    const o = await out(fileConvRun({ toolId: 'file_conversion.csv_to_sql', inputs: { csv: 'id,name\n1,Alice,EXTRA\n2' } } as any));
    const sql = String(o.sql);
    expect(sql).not.toContain('EXTRA');
    expect(sql).toContain("('2', NULL)");
  });
  it('json_to_sql serializes nested objects as JSON strings (not [object Object])', async () => {
    const o = await out(fileConvRun({ toolId: 'file_conversion.json_to_sql', inputs: { json: '[{"id":1,"meta":{"a":1}}]' } } as any));
    expect(String(o.sql)).toContain('{"a":1}');
    expect(String(o.sql)).not.toContain('[object Object]');
  });
});

describe('Wave-2 YELLOW — tsv_converter row_count semantics', () => {
  it('reports the same data-row count for CSV and JSON targets (header excluded)', async () => {
    const tsv = 'name\tage\nAda\t36\nGrace\t41';
    const csv = await out(fileConvRun({ toolId: 'file_conversion.tsv_converter', inputs: { tsv, target: 'csv' } } as any));
    const json = await out(fileConvRun({ toolId: 'file_conversion.tsv_converter', inputs: { tsv, target: 'json' } } as any));
    expect(csv.row_count).toBe(2);
    expect(json.row_count).toBe(2);
    expect(csv.total_rows).toBe(3);
  });
});

describe('Deep-tail — seo sitemap_generator spec validation', () => {
  it('rejects a relative (non-absolute) URL', async () => {
    const r = await seoRun({ toolId: 'seo.sitemap_generator', inputs: { urls: [{ url: '/about' }] } } as any);
    expect(r.ok).toBe(false);
  });
  it('rejects an invalid change_freq', async () => {
    const r = await seoRun({ toolId: 'seo.sitemap_generator', inputs: { urls: [{ url: 'https://x.com/', change_freq: 'often' }] } } as any);
    expect(r.ok).toBe(false);
  });
  it('rejects an out-of-range priority', async () => {
    const r = await seoRun({ toolId: 'seo.sitemap_generator', inputs: { urls: [{ url: 'https://x.com/', priority: 5 }] } } as any);
    expect(r.ok).toBe(false);
  });
  it('accepts a valid entry', async () => {
    const o = await out(seoRun({ toolId: 'seo.sitemap_generator', inputs: { urls: [{ url: 'https://x.com/', change_freq: 'Weekly', priority: 0.8 }] } } as any));
    expect(o.sitemap_xml).toContain('<changefreq>weekly</changefreq>');
    expect(o.sitemap_xml).toContain('<priority>0.8</priority>');
  });
});

describe('Wave-2 YELLOW — svg_sprite_generator strips active content', () => {
  it('removes <script> and on* handlers from pasted SVG inner markup', async () => {
    const o = await out(svgRun({
      toolId: 'svg.svg_sprite_generator',
      inputs: { items: [{ id: 'evil', svg: '<svg viewBox="0 0 24 24"><script>alert(1)</script><rect onload="alert(2)" width="24" height="24"/></svg>' }] },
    } as any));
    expect(o.code).not.toMatch(/<script/i);
    expect(o.code).not.toMatch(/onload/i);
    expect(o.code).toContain('<rect');
  });
});
