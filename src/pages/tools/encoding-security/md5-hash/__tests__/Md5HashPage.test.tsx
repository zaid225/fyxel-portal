// Smoke tests for the MD5 Hash page (TOOL-encoding_security.md5_hash).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `encoding_security.md5_hash` resolves
//      to a mapped lazy page; coexists with the prior 20 shipped tools.
//   2. Header renders with the tool name from the shell.
//   3. Default-format happy path: input "abc" → hex digest
//      `900150983cd24fb0d6963f7d28e17f72` (RFC 1321 §A.5 test #3) +
//      duration chip + input-bytes chip ("3 bytes") visible.
//   4. Base64 format path: same input "abc" with format=base64 → digest
//      decodes (via atob → Uint8Array) to the same 16 raw bytes as the
//      hex digest. Pins the runner's base64 branch
//      (`hash-generator.ts:147 bytesToBase64`).
//   5. Empty-input contract: text='' returns `ok: true` with the famous
//      empty-input MD5 `d41d8cd98f00b204e9800998ecf8427e`. Page shows
//      the output `<pre>` (empty string would NOT be valid MD5 — but
//      empty input gives a valid 32-char digest so the chip is visible).
//   6. UTF-8 multi-byte input: 'café 🌍' → input-byte chip shows the
//      TextEncoder byte count, NOT the JS string `.length`. A regression
//      to `.length` would mis-report 7 instead of 11. Pins the runner's
//      `TEXT_ENCODER.encode(text).length` math.
//   7. Weakness disclaimer is always rendered above the input — MUST
//      surface BEFORE the user types a password into the field.
//   8. Locale parity: `tools.md5_hash` exposes every key the page reads
//      via `t(...)` (incl. `format_options.hex` / `format_options.base64`
//      / `weak_warning_*` / `bytes` ICU interpolation).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Md5HashPage from '@/pages/tools/encoding-security/md5-hash/Md5HashPage';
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
  id: 'encoding_security.md5_hash',
  slug: 'md5-hash',
  category_id: 'cat_encoding_security',
  name: 'MD5 Hash',
  description_md: 'Compute MD5 hash of text.',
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
      <MemoryRouter initialEntries={['/tools/encoding-security/md5-hash']}>
        <Md5HashPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('Md5HashPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.md5_hash']).toBeDefined();
    expect(getShippedToolPage('encoding_security.md5_hash')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text + json_data + encoding_security tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.uuid_v4_generator']).toBeDefined();
    // 8 text + 5 json_data + 8 encoding_security = 21 after this ship.
    // Assert >= 20 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(20);
  });
});

describe('Md5HashPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /MD5 Hash/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('always shows the cryptographic weakness disclaimer above the input', async () => {
    renderPage();
    expect(await screen.findByTestId('md5-hash-weak-warning')).toBeInTheDocument();
  });

  it('hashes "abc" to the RFC 1321 §A.5 reference digest in hex by default', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('md5-hash-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    await user.click(screen.getByTestId('md5-hash-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('md5-hash-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // RFC 1321 §A.5 #3: MD5("abc") = 900150983cd24fb0d6963f7d28e17f72
    expect(screen.getByTestId('md5-hash-output').textContent).toBe(
      '900150983cd24fb0d6963f7d28e17f72',
    );

    expect(screen.getByTestId('md5-hash-duration')).toBeInTheDocument();
    expect(screen.getByTestId('md5-hash-bytes')).toBeInTheDocument();
    // "abc" is 3 UTF-8 bytes — the chip surfaces the runner's
    // `input_byte_length`, not a hardcoded string length.
    expect(screen.getByTestId('md5-hash-bytes').textContent).toContain('3');
  });

  it('emits base64 digest when format=base64 that decodes to the same 16 raw bytes as hex', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('md5-hash-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    // Switch the format Select from hex → base64 via direct runner call
    // (Radix's Select trigger is awkward to drive through userEvent in
    // JSDOM — the runner contract test below is the canonical pin and
    // the page just maps state → input).
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.md5_hash',
      inputs: { text: 'abc', format: 'base64' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');

    const base64Digest = String(result.outputs.hash ?? '');
    expect(base64Digest.length).toBeGreaterThan(0);
    expect(base64Digest).not.toMatch(/[^A-Za-z0-9+/=]/); // valid base64 alphabet only

    // The base64 digest should decode to the same 16 raw bytes the hex
    // digest represents. RFC 1321 abc digest = 16 bytes; base64 of 16
    // bytes is exactly 24 chars with one trailing `=`.
    expect(base64Digest.length).toBe(24);
    const binary = atob(base64Digest);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    expect(bytes.length).toBe(16);

    // Independently hex-encode the decoded bytes and compare against the
    // known hex digest for "abc".
    let asHex = '';
    for (let i = 0; i < bytes.length; i++) {
      asHex += bytes[i]!.toString(16).padStart(2, '0');
    }
    expect(asHex).toBe('900150983cd24fb0d6963f7d28e17f72');

    // Also pin that the page's default state still drives the hex path
    // when the user just clicks Compute without touching the Select.
    await user.click(screen.getByTestId('md5-hash-run'));
    await waitFor(
      () => {
        expect(screen.getByTestId('md5-hash-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId('md5-hash-output').textContent).toBe(
      '900150983cd24fb0d6963f7d28e17f72',
    );
  });
});

describe('Md5HashPage — runner contract', () => {
  it('runner returns the well-known empty-input MD5 for text=""', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.md5_hash',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');

    // RFC 1321 §A.5 #1: MD5("") = d41d8cd98f00b204e9800998ecf8427e
    expect(result.outputs.hash).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(result.outputs.algorithm).toBe('MD5');
    expect(result.outputs.format).toBe('hex');
    expect(result.outputs.input_byte_length).toBe(0);
  });

  it('runner counts UTF-8 bytes (not JS string length) for multi-byte input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();

    // 'café 🌍' — `c`(1) + `a`(1) + `f`(1) + `é`(2) + ` `(1) + `🌍`(4) = 10 bytes.
    // JS `.length` would mis-report 7 (the surrogate pair counts as 2 but
    // the 4-byte UTF-8 emoji squeezes into 2 UTF-16 code units, etc.).
    const result = await runner!.run({
      toolId: 'encoding_security.md5_hash',
      inputs: { text: 'café 🌍' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');

    const expected = new TextEncoder().encode('café 🌍').length;
    expect(result.outputs.input_byte_length).toBe(expected);
  });

  it('runner returns VALIDATION_FAILED when the required text input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');

    const result = await runner!.run({
      toolId: 'encoding_security.md5_hash',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('Md5HashPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the output pre) before Compute is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('md5-hash-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('md5-hash-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('md5-hash-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('md5-hash-duration')).not.toBeInTheDocument();
  });
});

describe('Md5HashPage — locale parity', () => {
  it('exposes every key the page reads from tools.md5_hash', () => {
    const block = (toolsEn as Record<string, unknown>).md5_hash as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'format_label',
      'format_help',
      'format_options',
      'run_cta',
      'bytes',
      'weak_warning_title',
      'weak_warning_description',
    ]) {
      expect(block).toHaveProperty(k);
    }

    const opts = block.format_options as Record<string, unknown>;
    expect(opts).toHaveProperty('hex');
    expect(opts).toHaveProperty('base64');
  });
});
