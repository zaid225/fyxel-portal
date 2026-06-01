// Smoke tests for the CSV to JSON page (TOOL-json_data.csv_to_json).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `json_data.csv_to_json` tool_id has a
//      mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 11 shipped tools (7 text + 4 json_data).
//   2. Happy path with headers: paste a 2-row CSV → Convert → output is
//      the exact pretty-printed JSON the runner emits (2-space indent),
//      duration chip + meta chip ("2 rows · 2 columns") both visible.
//   3. Runner contract — RFC 4180 quoting: paste quoted fields with
//      embedded delimiters / escaped quotes → output parses back to the
//      expected object shape (mirrors `json_data-runner.test.ts:155-168`
//      from the page surface so the quote-unescape stays load-bearing).
//   4. Runner contract — empty input: directly invoke the runner with
//      `csv: ''` → `ok: true`, `outputs.json` is `[]`, `outputs.text` is
//      `undefined` (the empty branch returns NO text field). This is the
//      canary the page's `readText`-returns-`''` defense protects.
//   5. Runner contract — has_header=false: directly invoke with
//      `has_header: false` → output `json` is an array of arrays,
//      `columns` is `null`. Pins the array-of-arrays branch so a future
//      runner re-shape is caught at the contract surface.
//   6. Locale parity: the `tools.csv_to_json` block exposes every key the
//      page reads via `t(...)`, including the four `delimiter_options.*`
//      sub-keys.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CsvToJsonPage from '@/pages/tools/json-data/csv-to-json/CsvToJsonPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// ─────────────────────────────────────────────────────────────────────────
// Test harness.
// ─────────────────────────────────────────────────────────────────────────

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_json_data',
  slug: 'json-data',
  name: 'JSON & Data Tools',
  icon: 'FileJson',
  description: 'JSON, CSV, YAML, and structured-data utilities.',
  sort_order: 20,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'json_data.csv_to_json',
  slug: 'csv-to-json',
  category_id: 'cat_json_data',
  name: 'CSV to JSON',
  description_md: 'Parse CSV into a JSON array of objects.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 50,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/csv-to-json']}>
        <CsvToJsonPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined },
      configurable: true,
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────
// Tests.
// ─────────────────────────────────────────────────────────────────────────

describe('CsvToJsonPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    expect(getShippedToolPage('json_data.csv_to_json')).toBeDefined();
    expect(getShippedToolPage('json_data.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior 11 shipped text + json_data tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_minify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_validate']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_to_csv']).toBeDefined();
    // 7 text + 5 json_data = 12 after this ship; assert ≥ 11 to stay
    // forward-compatible with concurrent ships in this batch.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(11);
  });
});

describe('CsvToJsonPage — happy path', () => {
  it('converts a 2-row CSV with headers to pretty-printed JSON when Convert is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `{` / `[` as keyboard descriptors. Use
    // the synthetic change event so the raw string lands verbatim — same
    // pattern as JsonToCsvPage.test.tsx.
    const input = (await screen.findByTestId('csv-to-json-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'a,b\n1,2\n3,4' } });

    await user.click(screen.getByTestId('csv-to-json-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('csv-to-json-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Pin the exact pretty-printed serialization the runner emits.
    // Matches `json_data-runner.ts:527`'s `JSON.stringify(data, null, 2)`.
    const expected = JSON.stringify(
      [
        { a: '1', b: '2' },
        { a: '3', b: '4' },
      ],
      null,
      2,
    );
    const output = screen.getByTestId('csv-to-json-output').textContent ?? '';
    expect(output).toBe(expected);

    expect(screen.getByTestId('csv-to-json-duration')).toBeInTheDocument();
    const meta = screen.getByTestId('csv-to-json-meta').textContent ?? '';
    expect(meta).toContain('2 rows');
    expect(meta).toContain('2 columns');
  });
});

describe('CsvToJsonPage — runner contract', () => {
  it('parses RFC 4180 quoted fields with embedded commas and escaped quotes', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('csv-to-json-input')) as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: { value: 'name,desc\n"Alice","She said ""hi"""\n"Bob","one, two"' },
    });

    await user.click(screen.getByTestId('csv-to-json-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('csv-to-json-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Parse the rendered text and pin the object shape (more readable
    // than asserting against the pretty-printed string with embedded
    // escaped quotes).
    const rendered = screen.getByTestId('csv-to-json-output').textContent ?? '';
    const parsed = JSON.parse(rendered);
    expect(parsed).toEqual([
      { name: 'Alice', desc: 'She said "hi"' },
      { name: 'Bob', desc: 'one, two' },
    ]);
  });

  it('runner short-circuits empty input to ok=true with no text field', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.csv_to_json',
      inputs: { csv: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as {
      json?: unknown;
      row_count?: unknown;
      text?: unknown;
    };
    expect(outputs.json).toEqual([]);
    expect(outputs.row_count).toBe(0);
    // Critical: empty branch returns NO text field. The page's `readText`
    // defense relies on this — if a future runner change starts emitting
    // `text: ''` here, the page still works but this canary forces a
    // conscious update.
    expect(outputs.text).toBeUndefined();
  });

  it('runner returns array-of-arrays + columns=null when has_header=false', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.csv_to_json',
      inputs: { csv: 'x,y\n1,2', has_header: false },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as {
      json?: unknown;
      columns?: unknown;
      row_count?: unknown;
    };
    expect(outputs.json).toEqual([
      ['x', 'y'],
      ['1', '2'],
    ]);
    expect(outputs.columns).toBeNull();
    expect(outputs.row_count).toBe(2);
  });
});

describe('CsvToJsonPage — locale parity', () => {
  it('exposes the keys the page reads from the tools.csv_to_json block', () => {
    const block = (toolsEn as Record<string, unknown>).csv_to_json as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'csv_label',
      'csv_placeholder',
      'csv_help',
      'delimiter_label',
      'has_header_label',
      'run_cta',
      'meta',
    ]) {
      expect(block).toHaveProperty(k);
    }
    const delimOpts = block.delimiter_options as Record<string, unknown>;
    expect(delimOpts).toBeDefined();
    for (const k of ['comma', 'semicolon', 'tab', 'pipe']) {
      expect(delimOpts).toHaveProperty(k);
    }
  });
});
