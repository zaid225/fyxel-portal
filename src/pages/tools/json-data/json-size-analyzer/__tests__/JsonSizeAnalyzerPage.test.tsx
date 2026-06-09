// Smoke tests for the JSON Size Analyzer page (TOOL-json_data.json_size_analyzer).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry: the tool_id has a mapped lazy page.
//   2. Header renders with the tool name.
//   3. Happy path: paste JSON → Analyze → summary tiles + count chips +
//      largest-keys table all render.
//   4. Runner contract: `jsonSizeAnalyzer()` returns numeric byte counts
//      and structured stats for valid JSON.
//   5. Error path: invalid JSON via the page → error alert.
//   6. Locale parity: `tools.json_size_analyzer` exposes all keys the page reads.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonSizeAnalyzerPage from '@/pages/tools/json-data/json-size-analyzer/JsonSizeAnalyzerPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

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
  id: 'json_data.json_size_analyzer',
  slug: 'json-size-analyzer',
  category_id: 'cat_json_data',
  name: 'JSON Size Analyzer',
  description_md: 'Analyze JSON byte footprint.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 20,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-size-analyzer']}>
        <JsonSizeAnalyzerPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonSizeAnalyzerPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_size_analyzer']).toBeDefined();
    expect(getShippedToolPage('json_data.json_size_analyzer')).toBeDefined();
  });
});

describe('JsonSizeAnalyzerPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /JSON Size Analyzer/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('analyzes valid JSON and renders summary + counts', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByTestId('json-size-analyzer-json') as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: { value: '{\n  "name": "Ada",\n  "tags": ["a", "b", "c"],\n  "active": true,\n  "nope": null\n}' },
    });

    await user.click(screen.getByTestId('json-size-analyzer-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-size-total')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Summary tiles
    expect(screen.getByTestId('json-size-total')).toBeInTheDocument();
    expect(screen.getByTestId('json-size-minified')).toBeInTheDocument();
    expect(screen.getByTestId('json-size-saved')).toBeInTheDocument();
    // Count chips
    expect(screen.getByTestId('json-size-depth')).toBeInTheDocument();
    expect(screen.getByTestId('json-size-strings')).toBeInTheDocument();
    expect(screen.getByTestId('json-size-arrays')).toBeInTheDocument();
    // Largest-keys table renders when there are entries
    expect(screen.getByTestId('json-size-largest-table')).toBeInTheDocument();
  });
});

describe('JsonSizeAnalyzerPage — runner contract', () => {
  it('runner returns stats with numeric byte counts', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.json_size_analyzer',
      inputs: { json: '{"a":1,"b":[2,3]}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const stats = (result.outputs.stats ?? {}) as Record<string, unknown>;
    expect(typeof stats.total_bytes).toBe('number');
    expect(typeof stats.minified_bytes).toBe('number');
    expect(typeof stats.depth).toBe('number');
    expect(Array.isArray(stats.largest_keys)).toBe(true);
  });

  it('runner returns VALIDATION_FAILED for invalid JSON', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_size_analyzer',
      inputs: { json: '{ not json' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonSizeAnalyzerPage — error path', () => {
  it('shows an error alert when invalid JSON is submitted', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByTestId('json-size-analyzer-json') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '{ broken' } });
    await user.click(screen.getByTestId('json-size-analyzer-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-size-analyzer-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
  });
});

describe('JsonSizeAnalyzerPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).json_size_analyzer as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'json_label', 'json_placeholder', 'help', 'run_cta',
      'total_label', 'minified_label', 'saved_label', 'depth_label', 'keys_label',
      'values_label', 'objects_label', 'arrays_label', 'strings_label', 'numbers_label',
      'booleans_label', 'largest_heading', 'path_col', 'size_col',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
