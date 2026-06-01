// Smoke tests for the JSON Validator page (TOOL-json_data.json_validate).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `json_data.json_validate` tool_id has
//      a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 9 shipped tools (7 text + 2 json_data).
//   2. Header renders with the tool name from the shell.
//   3. Happy path: paste valid JSON → Validate → green "Valid JSON"
//      verdict appears, runner duration is surfaced. Invalid-verdict
//      panel must NOT appear.
//   4. Invalid path: paste broken JSON → Validate → red "Invalid JSON"
//      verdict appears with the runner's raw parser message + line/col
//      location. The page renders both via the same successful-run
//      branch (no Alert / errorCode path) — pinning the load-bearing
//      contract that `jsonValidate()` returns `ok: true` for malformed
//      input.
//   5. Runner contract (direct): `jsonValidate()` returns valid:true with
//      `error: null` and `location: null` for `{"a":1}` — confirms the
//      shape the page's normaliser expects.
//   6. Runner contract (direct): `jsonValidate()` returns valid:false
//      with a string `error` for `{` and (when the runtime parser
//      surfaces a position) a `location` object — confirms the page's
//      defensive normaliser correctly preserves the location triple.
//   7. Runner empty-input contract: empty/whitespace input returns
//      ok:true with valid:false + error 'Empty input' + no location
//      (NOT a thrown VALIDATION_FAILED). Distinguishes validate from
//      format/minify — pins the divergence so a future runner change
//      that re-aligns the three handlers' error-surfacing doesn't
//      silently break this page's no-Alert UX.
//   8. Locale parity: `tools.json_validate` exposes the keys the page
//      reads (title, description, json_label, json_placeholder,
//      json_help, run_cta, result.valid_title, result.valid_blurb,
//      result.invalid_title, result.location).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonValidatePage from '@/pages/tools/json-data/json-validate/JsonValidatePage';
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
  id: 'json_data.json_validate',
  slug: 'json-validate',
  category_id: 'cat_json_data',
  name: 'JSON Validator',
  description_md: 'Validate JSON with line/col errors.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 30,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-validate']}>
        <JsonValidatePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonValidatePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_validate']).toBeDefined();
    expect(getShippedToolPage('json_data.json_validate')).toBeDefined();
    expect(getShippedToolPage('json_data.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text + json_data tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_minify']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(10);
  });
});

describe('JsonValidatePage — header', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /JSON Validator/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });
});

describe('JsonValidatePage — happy path', () => {
  it('shows the green valid verdict for valid JSON', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('json-validate-input')) as HTMLTextAreaElement;
    // `userEvent.type` interprets `[` / `]` / `{` / `}` as keyboard
    // descriptors. Use the synthetic change event so the raw string lands
    // in the textarea verbatim — same gotcha as the json_format /
    // json_minify smoke tests.
    fireEvent.change(input, { target: { value: '{"hello":"world","n":[1,2,3]}' } });

    await user.click(screen.getByTestId('json-validate-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-validate-verdict-valid')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('json-validate-verdict-invalid')).not.toBeInTheDocument();
    expect(screen.queryByTestId('json-validate-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('json-validate-duration')).toBeInTheDocument();
  });
});

describe('JsonValidatePage — invalid path', () => {
  it('shows the red invalid verdict with the parser error message for broken JSON', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('json-validate-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '{"oops": }' } });

    await user.click(screen.getByTestId('json-validate-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-validate-verdict-invalid')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    // No destructive Alert — the runner returned ok:true.
    expect(screen.queryByTestId('json-validate-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('json-validate-verdict-valid')).not.toBeInTheDocument();
    // The runner surfaces the raw parser message verbatim.
    const msg = screen.getByTestId('json-validate-error-message').textContent ?? '';
    expect(msg.toLowerCase()).toMatch(/unexpected|expected|json/);
  });
});

describe('JsonValidatePage — runner contract', () => {
  it('runner returns valid:true with null error + location for valid JSON', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'json_data.json_validate',
      inputs: { json: '{"a":1,"b":[2,3]}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs).toEqual({ valid: true, error: null, location: null });
  });

  it('runner returns valid:false with a parser error message for broken JSON (ok=true overall)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');

    const result = await runner!.run({
      toolId: 'json_data.json_validate',
      inputs: { json: '{ "missing": ' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { valid: boolean; error: string | null; location: unknown };
    expect(out.valid).toBe(false);
    expect(typeof out.error).toBe('string');
    expect((out.error as string).toLowerCase()).toMatch(/unexpected|expected|json/);
    // `location` is null OR a `{line, column, position}` triple depending on
    // the JS runtime's parser message format. Both shapes are accepted.
    if (out.location !== null) {
      const loc = out.location as { line: unknown; column: unknown; position: unknown };
      expect(typeof loc.line).toBe('number');
      expect(typeof loc.column).toBe('number');
      expect(typeof loc.position).toBe('number');
    }
  });

  it('runner gracefully handles empty input — returns ok:true with valid:false (no VALIDATION_FAILED throw)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');

    const result = await runner!.run({
      toolId: 'json_data.json_validate',
      inputs: { json: '   ' },
    });
    // KEY DIVERGENCE from json_format / json_minify: empty input does
    // NOT throw ValidationError here. It's a verdict.
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs as { valid: boolean; error: string | null; location: unknown };
    expect(out.valid).toBe(false);
    expect(out.error).toBe('Empty input');
    expect(out.location).toBeNull();
  });
});

describe('JsonValidatePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.json_validate block', () => {
    const block = (toolsEn as Record<string, unknown>).json_validate as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'json_label',
      'json_placeholder',
      'json_help',
      'run_cta',
    ]) {
      expect(block).toHaveProperty(k);
    }
    const result = block.result as Record<string, unknown>;
    expect(result).toBeDefined();
    for (const k of ['valid_title', 'valid_blurb', 'invalid_title', 'location']) {
      expect(result).toHaveProperty(k);
    }
  });
});
