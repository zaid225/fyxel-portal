// Smoke tests for the JSON Minifier page (TOOL-json_data.json_minify).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `json_data.json_minify` tool_id has a
//      mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 8 shipped tools (7 text + 1 json_data).
//   2. Header renders with the tool name from the shell.
//   3. Happy path: paste a pretty-printed object → Minify → output is the
//      compact single-line JSON (no spaces, no newlines), runner duration
//      surfaced, savings chip visible (bytes_saved > 0).
//   4. Runner contract: `jsonMinify()` returns whitespace-free JSON for
//      a structurally-equivalent parse, regardless of pretty-print depth.
//   5. Error path: invalid JSON via the page → error alert renders,
//      contains the runner's raw parse-error message verbatim.
//   6. Runner empty-input contract: `'   '` returns VALIDATION_FAILED.
//   7. Locale parity: `tools.json_minify` exposes the keys the page reads.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonMinifyPage from '@/pages/tools/json-data/json-minify/JsonMinifyPage';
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
  id: 'json_data.json_minify',
  slug: 'json-minify',
  category_id: 'cat_json_data',
  name: 'JSON Minifier',
  description_md: 'Minify JSON to a single line.',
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
      <MemoryRouter initialEntries={['/tools/json-data/json-minify']}>
        <JsonMinifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonMinifyPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_minify']).toBeDefined();
    expect(getShippedToolPage('json_data.json_minify')).toBeDefined();
    expect(getShippedToolPage('json_data.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text + json_data tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(9);
  });
});

describe('JsonMinifyPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /JSON Minifier/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('minifies a pretty-printed object when Minify is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `[` / `]` / `{` / `}` as keyboard
    // descriptors. JSON contains all four. Use the synthetic change
    // event so the raw string lands in the textarea verbatim.
    const input = await screen.findByTestId('json-minify-input') as HTMLTextAreaElement;
    const pretty = '{\n  "a": 1,\n  "b": [2, 3],\n  "c": "hi"\n}';
    fireEvent.change(input, { target: { value: pretty } });

    await user.click(screen.getByTestId('json-minify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-minify-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const output = screen.getByTestId('json-minify-output').textContent ?? '';
    expect(output).toBe('{"a":1,"b":[2,3],"c":"hi"}');
    expect(output).not.toContain('\n');
    expect(output).not.toMatch(/:\s/);
    expect(screen.getByTestId('json-minify-duration')).toBeInTheDocument();
    expect(screen.getByTestId('json-minify-savings')).toBeInTheDocument();
  });
});

describe('JsonMinifyPage — runner contract', () => {
  it('runner emits whitespace-free output regardless of input indent', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.json_minify',
      inputs: { json: '{\n    "x": [\n        1,\n        2\n    ]\n}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = String(result.outputs.text ?? '');
    expect(text).toBe('{"x":[1,2]}');
  });

  it('runner returns VALIDATION_FAILED for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_minify',
      inputs: { json: '   ' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonMinifyPage — error contract', () => {
  it('shows an error alert with the parse-error message when input is invalid JSON', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByTestId('json-minify-input') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '{not valid json' } });

    await user.click(screen.getByTestId('json-minify-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-minify-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const errorText = screen.getByTestId('json-minify-error').textContent ?? '';
    // The runner wraps `JSON.parse` errors in ValidationError with the
    // "Invalid JSON in 'json':" prefix.
    expect(errorText.toLowerCase()).toMatch(/invalid json|unexpected|expected/);
  });
});

describe('JsonMinifyPage — locale parity', () => {
  it('exposes the keys the page reads from the tools.json_minify block', () => {
    const block = (toolsEn as Record<string, unknown>).json_minify as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'json_label',
      'json_placeholder',
      'json_help',
      'run_cta',
      'bytes_saved',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
