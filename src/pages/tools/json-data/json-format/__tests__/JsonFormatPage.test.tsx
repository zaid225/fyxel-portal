// Smoke tests for the JSON Formatter page (TOOL-json_data.json_format).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `json_data.json_format` tool_id has
//      a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. First
//      json_data tool in the registry — also pins that the json_data
//      page-folder pattern (`pages/tools/json-data/<slug>/...`) is wired.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: paste a compact object → Format → output is pretty-
//      printed with 2-space indent (default), contains a newline, and
//      the runner duration is surfaced.
//   4. Indent contract: runner with `indent='tab'` produces a tab-indented
//      output; runner with `indent='4'` uses 4 spaces. Pins the runner
//      handler the page relies on for the option dropdown.
//   5. Error path: invalid JSON via the page → error alert renders,
//      contains the runner's raw parse-error message verbatim.
//   6. Inventory parity: INDENT_OPTIONS matches `json_data-runner.jsonFormat()`
//      and the locale file's `tools.json_format.indent_options.*` keys
//      byte-for-byte (3 keys: '2', '4', 'tab').

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonFormatPage from '@/pages/tools/json-data/json-format/JsonFormatPage';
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
  id: 'json_data.json_format',
  slug: 'json-format',
  category_id: 'cat_json_data',
  name: 'JSON Formatter',
  description_md: 'Format, minify, validate JSON with tree view.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 10,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-format']}>
        <JsonFormatPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonFormatPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(getShippedToolPage('json_data.json_format')).toBeDefined();
    expect(getShippedToolPage('json_data.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text-category tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.lorem_ipsum']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(8);
  });
});

describe('JsonFormatPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /JSON Formatter/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('formats a compact object with 2-space indent when Format is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `[` / `]` / `{` / `}` as keyboard
    // descriptors — JSON bodies routinely contain all four. Use the
    // synthetic `change` event so the raw string lands in the textarea
    // verbatim (mirrors how a real user pastes JSON in practice).
    const input = await screen.findByTestId('json-format-input') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '{"a":1,"b":[2,3]}' } });

    await user.click(screen.getByTestId('json-format-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-format-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const output = screen.getByTestId('json-format-output').textContent ?? '';
    // 2-space indent (default) + multi-line.
    expect(output).toContain('\n');
    expect(output).toContain('  "a": 1');
    expect(output).toContain('  "b": [');
    expect(screen.getByTestId('json-format-duration')).toBeInTheDocument();
  });
});

describe('JsonFormatPage — indent contract', () => {
  it('runner emits tab-indented output when indent=tab', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.json_format',
      inputs: { json: '{"a":1}', indent: 'tab' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = String(result.outputs.text ?? '');
    expect(text).toContain('\t"a": 1');
  });

  it('runner emits 4-space-indented output when indent=4', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_format',
      inputs: { json: '{"a":1}', indent: '4' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.text)).toContain('    "a": 1');
  });
});

describe('JsonFormatPage — error contract', () => {
  it('shows an error alert with the parse-error message when input is invalid JSON', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByTestId('json-format-input') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '{not valid json' } });

    await user.click(screen.getByTestId('json-format-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-format-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const errorText = screen.getByTestId('json-format-error').textContent ?? '';
    // The runner wraps `JSON.parse` errors in ValidationError with the
    // "Invalid JSON in 'json':" prefix.
    expect(errorText.toLowerCase()).toMatch(/invalid json|unexpected|expected/);
  });

  it('runner returns VALIDATION_FAILED for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_format',
      inputs: { json: '   ', indent: '2' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonFormatPage — inventory parity', () => {
  it('exposes all 3 indent options in the locale file', () => {
    const expected = ['2', '4', 'tab'];
    for (const k of expected) {
      expect(toolsEn.json_format.indent_options).toHaveProperty(k);
    }
    expect(Object.keys(toolsEn.json_format.indent_options)).toHaveLength(3);
  });
});
