// Smoke tests for the SHA-512 Hash page (TOOL-encoding_security.sha512_hash).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `encoding_security.sha512_hash` resolves
//      to a mapped lazy page; coexists with the prior 23 shipped tools.
//   2. Header renders with the tool name from the shell.
//   3. **NO weakness disclaimer** is rendered — SHA-512 is part of the
//      SHA-2 family and is currently strong (NIST SP 800-131A keeps
//      SHA-512 in the "acceptable" set). Pins the deliberate delta vs
//      MD5HashPage / Sha1HashPage which both render an Alert.
//   4. Default-format happy path: input "abc" → 128-char hex digest
//      (FIPS 180-4 §C.1 reference) + duration chip + input-bytes chip
//      ("3 bytes") visible.
//   5. Base64 format path: input "abc" with format=base64 → digest
//      decodes (via atob → Uint8Array) to the same 64 raw bytes as the
//      hex digest. Pins the runner's base64 branch + the SHA-512-specific
//      digest size (64 bytes vs SHA-256's 32 / SHA-1's 20 / MD5's 16).
//   6. Empty-input contract: text='' returns `ok: true` with the famous
//      empty-input SHA-512 digest (cf83e1357... 128 hex chars).
//   7. UTF-8 multi-byte input: 'café 🌍' → input-byte chip reflects the
//      TextEncoder byte count, NOT the JS string `.length`. Pins the
//      runner's `TEXT_ENCODER.encode(text).length` math (regression to
//      JS `.length` would mis-report 8 vs the correct 11 bytes).
//   8. `algorithm` field is the literal string `'SHA-512'` (with the
//      dash) — pins the Web Crypto naming the runner forwards verbatim.
//   9. Locale parity: `tools.sha512_hash` exposes every key the page
//      reads via `t(...)` and DOES NOT include `weak_warning_*` keys
//      (which would imply a forgotten Alert block).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Sha512HashPage from '@/pages/tools/encoding-security/sha512-hash/Sha512HashPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// ─────────────────────────────────────────────────────────────────────────
// Reference vectors (FIPS 180-4 §C.1 / well-known empty-input digest).
// ─────────────────────────────────────────────────────────────────────────

// SHA-512("abc"), FIPS 180-4 §C.1.
const ABC_HEX =
  'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
  '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';

// SHA-512("") — well-known empty-input digest, e.g. RFC 6234.
const EMPTY_HEX =
  'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce' +
  '47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e';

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
  id: 'encoding_security.sha512_hash',
  slug: 'sha512-hash',
  category_id: 'cat_encoding_security',
  name: 'SHA-512 Hash',
  description_md: 'Compute SHA-512 hash of text.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 23,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/sha512-hash']}>
        <Sha512HashPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('Sha512HashPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.sha512_hash']).toBeDefined();
    expect(getShippedToolPage('encoding_security.sha512_hash')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped text + json_data + encoding_security tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.json_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.uuid_v4_generator']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.md5_hash']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.sha1_hash']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.sha256_hash']).toBeDefined();
    // 8 text + 5 json_data + 11 encoding_security = 24 after this ship.
    // Assert >= 23 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(23);
  });
});

describe('Sha512HashPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /SHA-512 Hash/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('does NOT render a cryptographic weakness disclaimer (SHA-512 is strong)', async () => {
    renderPage();
    // The MD5 and SHA-1 pages render `data-testid="*-weak-warning"` Alerts.
    // SHA-512 must NOT render one — regressing this would imply the page
    // copied a stale Alert from a parent family member.
    await screen.findByTestId('sha512-hash-input');
    expect(screen.queryByTestId('sha512-hash-weak-warning')).not.toBeInTheDocument();
  });

  it('hashes "abc" to the FIPS 180-4 §C.1 reference digest in hex by default', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('sha512-hash-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    await user.click(screen.getByTestId('sha512-hash-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('sha512-hash-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('sha512-hash-output').textContent).toBe(ABC_HEX);
    // SHA-512 hex digest is 128 chars (64 bytes × 2).
    expect(screen.getByTestId('sha512-hash-output').textContent!.length).toBe(128);

    expect(screen.getByTestId('sha512-hash-duration')).toBeInTheDocument();
    expect(screen.getByTestId('sha512-hash-bytes')).toBeInTheDocument();
    // "abc" is 3 UTF-8 bytes — the chip surfaces the runner's
    // `input_byte_length`, not a hardcoded string length.
    expect(screen.getByTestId('sha512-hash-bytes').textContent).toContain('3');
  });

  it('emits base64 digest when format=base64 that decodes to the same 64 raw bytes as hex', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('sha512-hash-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'abc' } });

    // Drive the runner directly for the base64 branch — Radix's Select
    // trigger is awkward to drive through userEvent in JSDOM (same
    // workaround as the MD5 / SHA-1 / SHA-256 page tests).
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.sha512_hash',
      inputs: { text: 'abc', format: 'base64' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');

    const base64Digest = String(result.outputs.hash ?? '');
    expect(base64Digest.length).toBeGreaterThan(0);
    expect(base64Digest).not.toMatch(/[^A-Za-z0-9+/=]/); // valid base64 alphabet only

    // SHA-512 digest is 64 bytes; base64 of 64 bytes is exactly 88 chars
    // with two trailing `=` (vs SHA-256's 44 / SHA-1's 28 / MD5's 24).
    expect(base64Digest.length).toBe(88);
    const binary = atob(base64Digest);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    expect(bytes.length).toBe(64);

    // Independently hex-encode the decoded bytes and compare against the
    // known hex digest for "abc".
    let asHex = '';
    for (let i = 0; i < bytes.length; i++) {
      asHex += bytes[i]!.toString(16).padStart(2, '0');
    }
    expect(asHex).toBe(ABC_HEX);

    // Also pin that the page's default state still drives the hex path
    // when the user just clicks Compute without touching the Select.
    await user.click(screen.getByTestId('sha512-hash-run'));
    await waitFor(
      () => {
        expect(screen.getByTestId('sha512-hash-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId('sha512-hash-output').textContent).toBe(ABC_HEX);
  });
});

describe('Sha512HashPage — runner contract', () => {
  it('runner returns the well-known empty-input SHA-512 for text=""', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.sha512_hash',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');

    // Well-known empty-input SHA-512 (RFC 6234 / FIPS 180-4 reference).
    expect(result.outputs.hash).toBe(EMPTY_HEX);
    // Pins the literal Web Crypto algorithm name (with the dash).
    expect(result.outputs.algorithm).toBe('SHA-512');
    expect(result.outputs.format).toBe('hex');
    expect(result.outputs.input_byte_length).toBe(0);
  });

  it('runner counts UTF-8 bytes (not JS string length) for multi-byte input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('hash-generator');
    expect(runner).toBeDefined();

    // 'café 🌍' — UTF-8 byte count via TextEncoder is the authoritative
    // measurement; JS `.length` would mis-report (the emoji is a
    // surrogate pair so `.length === 8` but TextEncoder gives 11).
    const result = await runner!.run({
      toolId: 'encoding_security.sha512_hash',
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
      toolId: 'encoding_security.sha512_hash',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('Sha512HashPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the output pre) before Compute is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('sha512-hash-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('sha512-hash-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sha512-hash-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sha512-hash-duration')).not.toBeInTheDocument();
  });
});

describe('Sha512HashPage — locale parity', () => {
  it('exposes every key the page reads from tools.sha512_hash', () => {
    const block = (toolsEn as Record<string, unknown>).sha512_hash as Record<string, unknown>;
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
    ]) {
      expect(block).toHaveProperty(k);
    }

    const opts = block.format_options as Record<string, unknown>;
    expect(opts).toHaveProperty('hex');
    expect(opts).toHaveProperty('base64');
  });

  it('does NOT include weak_warning_* keys (SHA-512 is strong)', () => {
    const block = (toolsEn as Record<string, unknown>).sha512_hash as Record<string, unknown>;
    expect(block).not.toHaveProperty('weak_warning_title');
    expect(block).not.toHaveProperty('weak_warning_description');
  });
});
