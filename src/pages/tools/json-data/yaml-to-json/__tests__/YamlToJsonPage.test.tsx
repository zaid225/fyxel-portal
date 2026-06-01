// Smoke tests for the YAML to JSON page (TOOL-json_data.yaml_to_json).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `json_data.yaml_to_json` resolves through
//      the dispatcher (coexists with the prior shipped tools — no
//      cross-pollination).
//   2. Header renders the inventory tool name from the shell.
//   3. Happy path: paste a 2-key YAML map → Convert → output is the
//      exact 2-space pretty JSON `{\n  "name": "Alice",\n  "age": 30\n}`
//      (input key order preserved by js-yaml v4's default load behavior).
//   4. Runner contract: nested YAML map round-trips to nested JSON
//      (pins the recursive structure passthrough through `yaml.load` +
//      `JSON.stringify(...,2)`).
//   5. Runner contract: a YAML sequence (top-level array) round-trips to
//      a JSON array — pins that we don't restrict to top-level maps
//      (which would surprise the very common "list of items" paste-in).
//   6. Validation: empty input → error alert (`VALIDATION_FAILED`).
//   7. Runner contract: malformed YAML surfaces as `VALIDATION_FAILED`
//      (NOT `HANDLER_THREW`) — the runner wraps js-yaml's `YAMLException`
//      in `ValidationError`. Pins the "syntax error → friendly error
//      copy" contract.
//   8. Safety contract: tagged `!!js/function` payloads do not become
//      callable values — js-yaml v4's `load()` rejects EXTENDED_SCHEMA
//      tags. Pins the safe-by-default schema choice documented in the
//      runner's `yamlToJson` block.
//   9. Locale parity: `tools.yaml_to_json` block exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import YamlToJsonPage from '@/pages/tools/json-data/yaml-to-json/YamlToJsonPage';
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
  id: 'json_data.yaml_to_json',
  slug: 'yaml-to-json',
  category_id: 'cat_json_data',
  name: 'YAML to JSON',
  description_md: 'Convert YAML to JSON.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 61,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/yaml-to-json']}>
        <YamlToJsonPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('YamlToJsonPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.yaml_to_json']).toBeDefined();
    expect(getShippedToolPage('json_data.yaml_to_json')).toBeDefined();
    expect(getShippedToolPage('json_data.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools without colliding', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_to_yaml']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(26);
  });
});

describe('YamlToJsonPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /YAML to JSON/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('converts a flat YAML map to pretty 2-space JSON when Convert is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    // YAML contains no special userEvent.type descriptors here, but use
    // fireEvent.change for consistency with the sibling tests + to
    // sidestep any future YAML payloads that include `{`/`[`.
    const input = (await screen.findByTestId('yaml-to-json-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'name: Alice\nage: 30' } });

    await user.click(screen.getByTestId('yaml-to-json-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('yaml-to-json-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const output = screen.getByTestId('yaml-to-json-output').textContent ?? '';
    // 2-space JSON.stringify, input key order preserved by js-yaml.
    expect(output).toBe('{\n  "name": "Alice",\n  "age": 30\n}');

    expect(screen.getByTestId('yaml-to-json-duration')).toBeInTheDocument();
  });
});

describe('YamlToJsonPage — runner contract', () => {
  it('round-trips a nested YAML map to nested JSON', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.yaml_to_json',
      inputs: { yaml: 'a:\n  b:\n    c: 1' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = (result.outputs as { text: string }).text;
    expect(text).toBe('{\n  "a": {\n    "b": {\n      "c": 1\n    }\n  }\n}');
  });

  it('parses a top-level YAML sequence to a JSON array', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.yaml_to_json',
      inputs: { yaml: '- 1\n- 2\n- 3' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = (result.outputs as { text: string }).text;
    expect(text).toBe('[\n  1,\n  2,\n  3\n]');
  });

  it('surfaces VALIDATION_FAILED on empty input', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave input empty; click Convert.
    await user.click(screen.getByTestId('yaml-to-json-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('yaml-to-json-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const errorText = screen.getByTestId('yaml-to-json-error').textContent ?? '';
    // Runner: ValidationError("'yaml' must not be empty").
    expect(errorText.toLowerCase()).toContain('empty');
  });

  it('surfaces VALIDATION_FAILED (not HANDLER_THREW) on malformed YAML', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    // Unbalanced flow-mapping braces — js-yaml raises YAMLException.
    const result = await runner!.run({
      toolId: 'json_data.yaml_to_json',
      inputs: { yaml: '{a: 1, b:' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    // Pin the wrapped error code — confirms the runner caught
    // YAMLException as ValidationError instead of leaking HANDLER_THREW.
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage?.toLowerCase()).toContain('yaml');
  });

  it('does NOT instantiate callable values from !!js/function tags (safe load)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    // js-yaml v4 DEFAULT_SCHEMA excludes !!js/function. The unknown tag
    // triggers a YAMLException which the runner wraps as
    // ValidationError. This pins the safe-by-default schema choice.
    const result = await runner!.run({
      toolId: 'json_data.yaml_to_json',
      inputs: {
        yaml: "fn: !!js/function 'function () { return 42 }'",
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('YamlToJsonPage — locale parity', () => {
  it('exposes the keys the page reads from the tools.yaml_to_json block', () => {
    const block = (toolsEn as Record<string, unknown>).yaml_to_json as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'yaml_label',
      'yaml_placeholder',
      'yaml_help',
      'run_cta',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
