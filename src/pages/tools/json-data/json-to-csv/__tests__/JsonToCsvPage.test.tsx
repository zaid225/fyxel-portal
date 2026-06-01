// Smoke tests for the JSON to CSV page (TOOL-json_data.json_to_csv).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `json_data.json_to_csv` tool_id has a
//      mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 10 shipped tools (7 text + 3 json_data).
//   2. Header renders with the tool name from the shell.
//   3. Happy path: paste a 2-element array of objects → Convert → output
//      is the exact RFC 4180 CSV "a,b\n1,2\n3,4" (matches the runner test
//      at line 134), duration chip + meta chip ("2 rows · 2 columns") both
//      visible.
//   4. Runner contract: pin the most user-facing failure — paste a
//      top-level object (not array) → error alert renders, message contains
//      "array" (case-insensitive). Mirrors the runner pin at
//      `json_data-runner.test.ts:280` from the page surface.
//   5. Runner contract: pin the empty-array short-circuit — directly
//      invoke the runner with `'[]'` → `ok: true`, `outputs.text === ''`.
//      The page's meta chip silently hides in this branch (covered by the
//      defensive readers in the page module).
//   6. Locale parity: the `tools.json_to_csv` block exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonToCsvPage from '@/pages/tools/json-data/json-to-csv/JsonToCsvPage';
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
  id: 'json_data.json_to_csv',
  slug: 'json-to-csv',
  category_id: 'cat_json_data',
  name: 'JSON to CSV',
  description_md: 'Convert a JSON array of objects to CSV.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 40,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-to-csv']}>
        <JsonToCsvPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonToCsvPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_to_csv']).toBeDefined();
    expect(getShippedToolPage('json_data.json_to_csv')).toBeDefined();
    expect(getShippedToolPage('json_data.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior 10 shipped text + json_data tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_minify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_validate']).toBeDefined();
    // 7 text + 4 json_data = 11; assert ≥ 10 to stay forward-compatible
    // with concurrent ships in this batch.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(10);
  });
});

describe('JsonToCsvPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /JSON to CSV/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('converts an array of objects to CSV when Convert is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `[` / `]` / `{` / `}` as keyboard
    // descriptors. JSON contains all four. Use the synthetic change
    // event so the raw string lands in the textarea verbatim.
    const input = (await screen.findByTestId('json-to-csv-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '[{"a":1,"b":2},{"a":3,"b":4}]' } });

    await user.click(screen.getByTestId('json-to-csv-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-to-csv-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const output = screen.getByTestId('json-to-csv-output').textContent ?? '';
    // Pin the exact RFC 4180 serialization the runner emits (no trailing
    // newline; row separator is `\n`). Matches `json_data-runner.test.ts:134`.
    expect(output).toBe('a,b\n1,2\n3,4');

    expect(screen.getByTestId('json-to-csv-duration')).toBeInTheDocument();
    const meta = screen.getByTestId('json-to-csv-meta').textContent ?? '';
    expect(meta).toContain('2 rows');
    expect(meta).toContain('2 columns');
  });
});

describe('JsonToCsvPage — runner contract', () => {
  it('surfaces the "must be array" error when input is a top-level object', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('json-to-csv-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '{"a":1}' } });

    await user.click(screen.getByTestId('json-to-csv-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-to-csv-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const errorText = screen.getByTestId('json-to-csv-error').textContent ?? '';
    // Runner: `ValidationError("JSON-to-CSV requires a top-level array of objects")`.
    expect(errorText.toLowerCase()).toContain('array');
  });

  it('runner short-circuits an empty array to ok=true with empty text', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.json_to_csv',
      inputs: { json: '[]' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const outputs = result.outputs as { text?: unknown };
    expect(outputs.text).toBe('');
  });
});

describe('JsonToCsvPage — locale parity', () => {
  it('exposes the keys the page reads from the tools.json_to_csv block', () => {
    const block = (toolsEn as Record<string, unknown>).json_to_csv as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'json_label',
      'json_placeholder',
      'json_help',
      'run_cta',
      'meta',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
