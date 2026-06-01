// Smoke tests for the URL Decode page (TOOL-encoding_security.url_decode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.url_decode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 15 shipped tools (7 text + 5 json_data + 3
//      encoding_security: base64_encode, base64_decode, url_encode).
//      `>= 15` assertion stays forward-compatible with concurrent ships.
//   2. Header renders with the tool name from the shell ("URL Decode",
//      level-1 heading).
//   3. Happy path through the rendered UI: "a%20b%2Fc%3Fd%3De" → Decode
//      → output is exactly "a b/c?d=e". Duration + length chips both
//      visible; length chip text contains "9 characters". Mirrors the
//      round-trip fixture in `encoding_security-runner.test.ts:75-92`
//      from the page surface.
//   4. Empty-input branch: click Run with empty input → placeholder
//      visible, no `<pre>`, no chips. Pins the page's `length > 0`
//      guard (same convention as url_encode + base64_decode).
//   5. VALIDATION_FAILED page-level surface: a malformed input like
//      "%ZZ" surfaces the destructive Alert with the validation-error
//      title — pins the error-rendering branch that doesn't exist on
//      url_encode (encodeURIComponent is a total function over JS
//      strings; decodeURIComponent throws on bad input).
//   6. Runner-direct contract pins (3 tests via `getRunner(...)`):
//        a) Empty input → `ok: true`, `outputs.text === ''`. Mirrors the
//           Base64DecodePage / UrlEncodePage convention for empty-input
//           contracts the UI surface defends against but doesn't display.
//        b) Malformed `'%ZZ'` → `ok: false`, errorCode is
//           VALIDATION_FAILED, errorMessage includes the
//           "Invalid URL-encoded input" prefix the runner attaches
//           verbatim from `ValidationError`. Pins that the runner's
//           try/catch around `decodeURIComponent` continues to map to
//           VALIDATION_FAILED (not HANDLER_THREW) so the page's error
//           blurb selector stays correct.
//        c) URI-mode-encoded input round-trip: the exact fixture from
//           UrlEncodePage's URI-mode test (`encodeURI` output) decodes
//           back to its source. Pins that `decodeURIComponent` correctly
//           inverts `encodeURI` output as well as `encodeURIComponent`
//           output — the foundation of the "no mode input" decision
//           documented in the page header.
//   7. Locale parity: `tools.url_decode` exposes every key the page
//      reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import UrlDecodePage from '@/pages/tools/encoding-security/url-decode/UrlDecodePage';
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
  id: 'encoding_security.url_decode',
  slug: 'url-decode',
  category_id: 'cat_encoding_security',
  name: 'URL Decode',
  description_md: 'Decode percent-encoded URLs.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 31,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/url-decode']}>
        <UrlDecodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('UrlDecodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_decode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.url_decode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_decode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_encode']).toBeDefined();
    // 7 text + 5 json_data + 4 encoding_security = 16 after this ship.
    // Assert >= 15 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(15);
  });
});

describe('UrlDecodePage — header', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /URL Decode/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });
});

describe('UrlDecodePage — happy path', () => {
  it('decodes "a%20b%2Fc%3Fd%3De" to "a b/c?d=e"', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `%` / `{` / `[` as keyboard descriptor
    // sequences. Use the synthetic change event so the raw string lands
    // verbatim — mirrors the convention used by UrlEncodePage /
    // Base64DecodePage / CsvToJsonPage.
    const input = (await screen.findByTestId('url-decode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'a%20b%2Fc%3Fd%3De' } });

    await user.click(screen.getByTestId('url-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('url-decode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Same well-known fixture as `encoding_security-runner.test.ts:91`.
    expect(screen.getByTestId('url-decode-output').textContent).toBe('a b/c?d=e');
    expect(screen.getByTestId('url-decode-duration')).toBeInTheDocument();
    const lengthChip = screen.getByTestId('url-decode-length').textContent ?? '';
    // 'a b/c?d=e' → 9 characters.
    expect(lengthChip).toContain('9 characters');
  });
});

describe('UrlDecodePage — empty output suppresses chips', () => {
  it('shows the placeholder (not an empty pre) when the input is blank', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Decode.
    await user.click(screen.getByTestId('url-decode-run'));

    await waitFor(
      () => {
        // After the run resolves, since output is '' the placeholder
        // stays visible.
        expect(screen.getByTestId('url-decode-output-placeholder')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('url-decode-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('url-decode-length')).not.toBeInTheDocument();
  });
});

describe('UrlDecodePage — VALIDATION_FAILED page-level surface', () => {
  it('renders the destructive Alert when the input is malformed', async () => {
    const user = userEvent.setup();
    renderPage();

    // `%ZZ` is not a valid percent-encoded triplet — `decodeURIComponent`
    // throws `URIError: URI malformed`, which the runner re-wraps as
    // `ValidationError('Invalid URL-encoded input: URI malformed')` and
    // the dispatcher surfaces as `errorCode: 'VALIDATION_FAILED'`.
    const input = (await screen.findByTestId('url-decode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '%ZZ' } });

    await user.click(screen.getByTestId('url-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('url-decode-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const alert = screen.getByTestId('url-decode-error');
    // The Alert renders the title blurb from `shell.error_validation`.
    expect(alert.textContent).toBeTruthy();
    expect(alert.textContent ?? '').not.toBe('');
    // The success branch should NOT have rendered.
    expect(screen.queryByTestId('url-decode-output')).not.toBeInTheDocument();
  });
});

describe('UrlDecodePage — runner contract', () => {
  it('runner returns ok=true with empty output for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.url_decode',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Empty input → empty output. The page suppresses chips + uses the
    // placeholder branch when output is empty — this contract test pins
    // the behavior the page's `length > 0` guard depends on.
    expect(result.outputs.text).toBe('');
  });

  it('runner returns VALIDATION_FAILED for malformed percent sequences', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.url_decode',
      inputs: { text: '%ZZ' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    // Pins that the runner's `try { decodeURIComponent } catch` branch
    // continues to wrap upstream URIError as ValidationError (so the
    // dispatcher emits VALIDATION_FAILED, not HANDLER_THREW). A future
    // refactor that lets the URIError escape unwrapped would break the
    // page's error blurb selector (`error_validation` vs `error_unknown`).
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage ?? '').toContain('Invalid URL-encoded input');
  });

  it('runner correctly inverts encodeURI output (no mode input needed)', async () => {
    // The page deliberately omits a mode Select because
    // `decodeURIComponent` inverts BOTH encoding modes. Feed in the exact
    // URI-mode fixture from `UrlEncodePage.test.tsx:198` and verify the
    // decoded text matches the original. Pins the "no mode input"
    // architectural decision at the runner-contract surface — if a
    // future runner refactor changed `decodeURIComponent` to a stricter
    // decoder that only handled `encodeURIComponent` output, the page
    // would need a mode Select after all.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.url_decode',
      inputs: { text: 'https://example.com/path?q=hello%20world&x=1' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('https://example.com/path?q=hello world&x=1');
  });
});

describe('UrlDecodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.url_decode block', () => {
    const block = (toolsEn as Record<string, unknown>).url_decode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'run_cta',
      'length',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
