// Smoke tests for the URL Encode page (TOOL-encoding_security.url_encode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.url_encode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 14 shipped tools (7 text + 5 json_data + 2
//      encoding_security).
//   2. Header renders with the tool name from the shell.
//   3. Happy path — component mode (default): "a b/c?d=e" → Encode →
//      output is exactly "a%20b%2Fc%3Fd%3De". Duration + length chips
//      both visible. Mirrors the runner-contract pin in
//      `encoding_security-runner.test.ts:75` from the page surface.
//   4. URI-mode page-level contract pin: a whole URL fed through the
//      runner with `mode: 'uri'` preserves `://?=&` but encodes the
//      space. Pins the `encodeURI` branch at the runner-direct surface
//      (clicking the Radix Select in JSDOM is flaky — same convention
//      as LoremIpsumPage's words-mode test).
//   5. Empty-input branch: click Run with empty input → placeholder
//      visible, no `<pre>`, no chips. Pins the page's `length > 0`
//      guard the runner contract depends on.
//   6. Runner-direct empty-input contract pin: text='' returns
//      `ok: true` with `outputs.text === ''`. Mirrors the
//      Base64EncodePage convention for empty-input contracts the UI
//      surface defends against but doesn't display.
//   7. Runner-direct mode fallthrough pin: a non-'uri' mode value
//      (deliberately invalid 'banana') falls through to
//      `encodeURIComponent`. Pins the documented behavior so a future
//      runner refactor that throws on unknown modes is caught at the
//      contract surface.
//   8. Locale parity: `tools.url_encode` exposes every key the page
//      reads via `t(...)`, including the two `mode_options.*` sub-keys.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import UrlEncodePage from '@/pages/tools/encoding-security/url-encode/UrlEncodePage';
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
  id: 'cat_encoding_security',
  slug: 'encoding-security',
  name: 'Encoding & Security Tools',
  icon: 'Lock',
  description: 'Encode, decode, hash, sign, verify.',
  sort_order: 30,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'encoding_security.url_encode',
  slug: 'url-encode',
  category_id: 'cat_encoding_security',
  name: 'URL Encode',
  description_md: 'Percent-encode URLs.',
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
      <MemoryRouter initialEntries={['/tools/encoding-security/url-encode']}>
        <UrlEncodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('UrlEncodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_encode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.url_encode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_decode']).toBeDefined();
    // 7 text + 5 json_data + 3 encoding_security = 15 after this ship.
    // Assert >= 14 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(14);
  });
});

describe('UrlEncodePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /URL Encode/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('component mode (default) encodes "a b/c?d=e" to "a%20b%2Fc%3Fd%3De"', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `{` / `[` as keyboard descriptors. Use
    // the synthetic change event so the raw string lands verbatim —
    // mirrors the convention used by CsvToJsonPage / Base64EncodePage.
    const input = (await screen.findByTestId('url-encode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'a b/c?d=e' } });

    await user.click(screen.getByTestId('url-encode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('url-encode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Same well-known fixture as `encoding_security-runner.test.ts:83`.
    expect(screen.getByTestId('url-encode-output').textContent).toBe('a%20b%2Fc%3Fd%3De');
    expect(screen.getByTestId('url-encode-duration')).toBeInTheDocument();
    const lengthChip = screen.getByTestId('url-encode-length').textContent ?? '';
    // 'a%20b%2Fc%3Fd%3De' → 17 characters (4 percent-encodes of 3 chars
    // each + 5 unreserved chars).
    expect(lengthChip).toContain('17 characters');
  });
});

describe('UrlEncodePage — runner contract', () => {
  it('runner URI mode preserves URL syntax while percent-encoding spaces', async () => {
    // URI-mode page-level pin. We exercise this through the runner-direct
    // path rather than clicking the shadcn Select (Radix Select interactions
    // are flaky in JSDOM — sibling pages CaseConverterPage / LoremIpsumPage
    // / CsvToJsonPage all use the runner-direct pattern for the same
    // reason). The page→runner wiring is exercised by the component-mode
    // happy-path test above; here we lock the `encodeURI` branch the
    // page surfaces unchanged when the user picks the "URI" option.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.url_encode',
      inputs: { text: 'https://example.com/path?q=hello world&x=1', mode: 'uri' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // `encodeURI` keeps `://?=&`; only the space becomes `%20`.
    expect(result.outputs.text).toBe('https://example.com/path?q=hello%20world&x=1');
  });

  it('runner returns ok=true with empty output for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.url_encode',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Empty input → empty output. The page suppresses chips + uses the
    // placeholder branch when output is empty — this contract test pins
    // the behavior the page's `length > 0` guard depends on.
    expect(result.outputs.text).toBe('');
  });

  it('runner falls through to component encoding for unknown mode values', async () => {
    // Worth pinning because the runner's `asString(inputs.mode, 'component')`
    // pattern accepts ANY string and only branches into `encodeURI` for the
    // literal `'uri'`. A future refactor that throws on unknown mode values
    // (e.g. switches to a Zod enum validator) would break the documented
    // "non-'uri' falls through to component" contract this page comment
    // block (and the inventory aliases) declare. This canary catches it
    // at the runner surface so the page doesn't suddenly start surfacing
    // VALIDATION_FAILED for inputs that used to work.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.url_encode',
      inputs: { text: '?', mode: 'banana' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // `?` is a reserved char under component encoding → `%3F`. URI mode
    // would leave it as `?`. Verifies the fallthrough branch took
    // component-mode, not uri-mode.
    expect(result.outputs.text).toBe('%3F');
  });
});

describe('UrlEncodePage — empty output suppresses chips', () => {
  it('shows the placeholder (not an empty pre) when the input is blank', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Encode.
    await user.click(screen.getByTestId('url-encode-run'));

    await waitFor(
      () => {
        // After the run resolves, since output is '' the placeholder
        // stays visible.
        expect(screen.getByTestId('url-encode-output-placeholder')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('url-encode-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('url-encode-length')).not.toBeInTheDocument();
  });
});

describe('UrlEncodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.url_encode block', () => {
    const block = (toolsEn as Record<string, unknown>).url_encode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'mode_label',
      'mode_help',
      'run_cta',
      'length',
    ]) {
      expect(block).toHaveProperty(k);
    }
    const modeOpts = block.mode_options as Record<string, unknown>;
    expect(modeOpts).toBeDefined();
    expect(modeOpts).toHaveProperty('component');
    expect(modeOpts).toHaveProperty('uri');
  });
});
