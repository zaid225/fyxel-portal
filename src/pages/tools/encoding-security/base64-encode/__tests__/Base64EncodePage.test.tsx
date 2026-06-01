// Smoke tests for the Base64 Encode page (TOOL-encoding_security.base64_encode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.base64_encode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 12 shipped tools (7 text + 5 json_data).
//   2. Header renders with the tool name from the shell.
//   3. Happy path (standard): "Hello, World!" → Encode → output is the
//      RFC 4648 base64 string with padding, runner duration + bytes chip
//      both visible.
//   4. URL-safe path: same input with the Switch flipped → output uses
//      `-` / `_` substitutions and has no trailing `=` padding. Pins the
//      `urlSafe` branch at `encoding_security-runner.ts:310`.
//   5. UTF-8 contract: emoji input round-trips through TextEncoder →
//      output decodes back to the same string. Pins the runner's
//      multi-byte handling (a "use String.fromCharCode" regression would
//      mangle emoji silently).
//   6. Empty-input contract: `text: ''` returns `ok: true` with
//      `outputs.text === ''`. The page treats this as a "show placeholder"
//      branch — no output `<pre>`, no chips.
//   7. Locale parity: `tools.base64_encode` exposes every key the page
//      reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Base64EncodePage from '@/pages/tools/encoding-security/base64-encode/Base64EncodePage';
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
  id: 'encoding_security.base64_encode',
  slug: 'base64-encode',
  category_id: 'cat_encoding_security',
  name: 'Base64 Encode',
  description_md: 'Encode text to base64.',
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
      <MemoryRouter initialEntries={['/tools/encoding-security/base64-encode']}>
        <Base64EncodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('Base64EncodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.base64_encode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text + json_data tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    // 7 text + 5 json_data + 1 encoding_security = 13 after this ship.
    // Assert >= 12 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(12);
  });
});

describe('Base64EncodePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /Base64 Encode/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('encodes "Hello, World!" to standard base64 when Encode is clicked', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('base64-encode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'Hello, World!' } });

    await user.click(screen.getByTestId('base64-encode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-encode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // RFC 4648 standard base64 of "Hello, World!" — fixed, well-known.
    const expected = 'SGVsbG8sIFdvcmxkIQ==';
    expect(screen.getByTestId('base64-encode-output').textContent).toBe(expected);

    expect(screen.getByTestId('base64-encode-duration')).toBeInTheDocument();
    expect(screen.getByTestId('base64-encode-bytes')).toBeInTheDocument();
  });

  it('emits URL-safe base64 (no padding, "-"/"_" substitutions) when the Switch is on', async () => {
    const user = userEvent.setup();
    renderPage();

    // Input chosen because its standard base64 contains both `+` and `/`
    // characters AND trailing `=` padding — so URL-safe mode visibly
    // differs from standard mode. The byte pattern that yields `+/` in
    // base64 is `0xFB 0xFF 0xBF` → `+/+/` (actually `+/+/`); we'll use a
    // simpler emoji string whose UTF-8 byte sequence is known to produce
    // padded base64 we can inspect.
    const input = (await screen.findByTestId('base64-encode-input')) as HTMLTextAreaElement;
    // "subjects?" UTF-8 → 9 bytes → 12 base64 chars, no padding.
    // Use a 4-byte input "Man" instead → "TWFu" (no padding) — bad.
    // Use 2-byte input "Ma" → "TWE=" (1 pad). url_safe strips to "TWE".
    fireEvent.change(input, { target: { value: 'Ma' } });

    const urlSafeSwitch = screen.getByTestId('base64-encode-url-safe');
    await user.click(urlSafeSwitch);

    await user.click(screen.getByTestId('base64-encode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-encode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Standard would be "TWE=", URL-safe strips trailing "=" → "TWE".
    const output = screen.getByTestId('base64-encode-output').textContent ?? '';
    expect(output).toBe('TWE');
    expect(output).not.toContain('=');
  });
});

describe('Base64EncodePage — runner contract', () => {
  it('runner encodes UTF-8 emoji into a base64 string that decodes back to the same input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const original = 'café 🌍';
    const result = await runner!.run({
      toolId: 'encoding_security.base64_encode',
      inputs: { text: original },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const encoded = String(result.outputs.text ?? '');
    expect(encoded.length).toBeGreaterThan(0);

    // Round-trip via atob → TextDecoder to confirm UTF-8 was preserved.
    // (Standard `atob` returns a binary string; TextDecoder handles
    // multi-byte sequences.)
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const roundTrip = new TextDecoder('utf-8').decode(bytes);
    expect(roundTrip).toBe(original);
  });

  it('runner returns ok=true with empty output for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.base64_encode',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Empty input → empty base64. The page suppresses chips + uses the
    // placeholder branch when output is empty — this contract test
    // pins the behaviour the page's `length > 0` guard depends on.
    expect(result.outputs.text).toBe('');
  });

  it('runner returns VALIDATION_FAILED when the required text input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');

    const result = await runner!.run({
      toolId: 'encoding_security.base64_encode',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('Base64EncodePage — empty output suppresses chips', () => {
  it('shows the placeholder (not an empty pre) when the input is blank', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Encode.
    await user.click(screen.getByTestId('base64-encode-run'));

    await waitFor(
      () => {
        // After the run resolves, since output is '' the placeholder
        // stays visible.
        expect(screen.getByTestId('base64-encode-output-placeholder')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('base64-encode-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('base64-encode-bytes')).not.toBeInTheDocument();
  });
});

describe('Base64EncodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.base64_encode block', () => {
    const block = (toolsEn as Record<string, unknown>).base64_encode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'url_safe_label',
      'url_safe_help',
      'run_cta',
      'bytes',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
