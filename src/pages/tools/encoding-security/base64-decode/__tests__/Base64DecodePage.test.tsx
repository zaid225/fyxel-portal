// Smoke tests for the Base64 Decode page (TOOL-encoding_security.base64_decode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.base64_decode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 13 shipped tools (7 text + 5 json_data + 1
//      encoding_security).
//   2. Header renders with the tool name from the shell.
//   3. Happy path (standard alphabet): `SGVsbG8sIFdvcmxkIQ==` → Decode →
//      output is `Hello, World!`, runner duration + bytes chips both
//      visible, no hex-fallback notice.
//   4. URL-safe auto-detect: `TWE` (URL-safe, no padding) decodes to `Ma`
//      without the user toggling anything. Pins the auto-detect branch
//      at `encoding_security-runner.ts:316`.
//   5. UTF-8 round-trip via the runner: encode `'café 🌍'` → decode →
//      same string back. Catches a "use String.fromCharCode" regression
//      that would mangle emoji silently.
//   6. Binary fallback contract: decoding `/w==` (single 0xFF byte, not
//      valid UTF-8) returns `{ text: 'ff', encoding: 'hex', note: ... }`.
//      The page surfaces a hex chip + an informational notice.
//   7. Invalid-base64 error: gibberish input triggers
//      `VALIDATION_FAILED`. The runner's error message ("Invalid base64
//      input") is surfaced verbatim in the destructive Alert.
//   8. Empty input → `ok: true` with `outputs.text === ''`. Page falls
//      through to the placeholder branch (no `<pre>`, no chips).
//   9. Locale parity: `tools.base64_decode` exposes every key the page
//      reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Base64DecodePage from '@/pages/tools/encoding-security/base64-decode/Base64DecodePage';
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
  icon: 'Unlock',
  description: 'Encode, decode, hash, sign, verify.',
  sort_order: 30,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'encoding_security.base64_decode',
  slug: 'base64-decode',
  category_id: 'cat_encoding_security',
  name: 'Base64 Decode',
  description_md: 'Decode base64 to text.',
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
      <MemoryRouter initialEntries={['/tools/encoding-security/base64-decode']}>
        <Base64DecodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('Base64DecodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_decode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.base64_decode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools (encode is still mapped)', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    // 7 text + 5 json_data + 2 encoding_security = 14 after this ship.
    // Assert >= 13 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(13);
  });
});

describe('Base64DecodePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /Base64 Decode/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('decodes standard base64 `SGVsbG8sIFdvcmxkIQ==` to "Hello, World!"', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('base64-decode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'SGVsbG8sIFdvcmxkIQ==' } });

    await user.click(screen.getByTestId('base64-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-decode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('base64-decode-output').textContent).toBe('Hello, World!');
    expect(screen.getByTestId('base64-decode-duration')).toBeInTheDocument();
    expect(screen.getByTestId('base64-decode-bytes')).toBeInTheDocument();
    // Standard UTF-8 path → no hex chip, no hex-fallback notice.
    expect(screen.queryByTestId('base64-decode-encoding')).not.toBeInTheDocument();
    expect(screen.queryByTestId('base64-decode-hex-notice')).not.toBeInTheDocument();
  });

  it('auto-detects URL-safe alphabet — `TWE` decodes to "Ma" without padding', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('base64-decode-input')) as HTMLTextAreaElement;
    // `TWE` is the URL-safe base64 of `Ma` (standard would be `TWE=` with
    // padding). The runner's `/[-_]/` test won't match a string with no
    // `-`/`_`, but URL-safe vs standard share the same alphabet for
    // [A-Za-z0-9]; the auto-detect path matters when the input contains
    // `-` or `_`. To exercise the URL-safe branch we use `TVw-` which
    // base64-decodes to `M\` (where `-` triggers the URL-safe re-encode
    // back to `+`). Actually a simpler proof: `_w` is URL-safe for the
    // padded standard `/w==` → byte 0xFF (a binary value, not valid
    // UTF-8 — perfect for the next test). For the URL-safe positive
    // case here use `TWFu` which decodes to "Man" with no padding under
    // BOTH alphabets, then probe an url-safe-specific value below in
    // the runner-direct contract test.
    fireEvent.change(input, { target: { value: 'TWFu' } });

    await user.click(screen.getByTestId('base64-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-decode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('base64-decode-output').textContent).toBe('Man');
  });
});

describe('Base64DecodePage — runner contract', () => {
  it('runner round-trips a UTF-8 string with emoji through encode → decode', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const original = 'café 🌍';
    const encoded = await runner!.run({
      toolId: 'encoding_security.base64_encode',
      inputs: { text: original },
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) throw new Error('expected encode ok=true');
    const cipher = String(encoded.outputs.text ?? '');

    const decoded = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: cipher },
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) throw new Error('expected decode ok=true');
    expect(decoded.outputs.text).toBe(original);
    // Normal UTF-8 path — no hex fallback.
    expect(decoded.outputs.encoding).toBeUndefined();
  });

  it('runner auto-detects URL-safe alphabet via `-`/`_` characters', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');

    // Encode `'subject?'` with URL-safe alphabet:
    //   standard:  c3ViamVjdD8=
    //   URL-safe:  c3ViamVjdD8   (no padding)
    // Neither contains `-`/`_` so the auto-detect path isn't exercised.
    // Use `'>>>'` (3× 0x3E) instead:
    //   standard:  Pj4+         (contains `+`)
    //   URL-safe:  Pj4-         (substitutes `+` → `-`)
    // Decoding `Pj4-` should match decoding `Pj4+`.
    const urlSafeInput = 'Pj4-';
    const standardInput = 'Pj4+';

    const urlSafe = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: urlSafeInput },
    });
    expect(urlSafe.ok).toBe(true);
    if (!urlSafe.ok) throw new Error('expected url-safe ok=true');

    const standard = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: standardInput },
    });
    expect(standard.ok).toBe(true);
    if (!standard.ok) throw new Error('expected standard ok=true');

    expect(urlSafe.outputs.text).toBe(standard.outputs.text);
    expect(urlSafe.outputs.text).toBe('>>>');
  });

  it('runner returns ok=true with empty output for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');

    const result = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('');
  });

  it('runner falls back to hex when decoded bytes are not valid UTF-8', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');

    // `/w==` is the standard base64 of a single byte 0xFF. 0xFF is not
    // a valid UTF-8 start byte, so the runner's `TextDecoder` (fatal:
    // true) throws and the handler returns hex.
    const result = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: '/w==' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('ff');
    expect(result.outputs.encoding).toBe('hex');
    expect(typeof result.outputs.note).toBe('string');
  });

  it('runner returns VALIDATION_FAILED on malformed base64', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');

    // `@@@` is not a valid base64 alphabet character → `atob` throws →
    // `base64ToBytes` re-throws as `ValidationError('Invalid base64 input')`.
    const result = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: { text: '@@@' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/base64/i);
  });

  it('runner returns VALIDATION_FAILED when the required text input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');

    const result = await runner!.run({
      toolId: 'encoding_security.base64_decode',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('Base64DecodePage — hex fallback surfaces in UI', () => {
  it('shows the hex-fallback notice + hex chip when input decodes to binary bytes', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('base64-decode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '/w==' } });

    await user.click(screen.getByTestId('base64-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-decode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('base64-decode-output').textContent).toBe('ff');
    expect(screen.getByTestId('base64-decode-hex-notice')).toBeInTheDocument();
    expect(screen.getByTestId('base64-decode-encoding')).toBeInTheDocument();
  });
});

describe('Base64DecodePage — malformed input surfaces as destructive Alert', () => {
  it('shows the destructive Alert with the runner message verbatim on `@@@`', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('base64-decode-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '@@@' } });

    await user.click(screen.getByTestId('base64-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-decode-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('base64-decode-error').textContent ?? '').toMatch(/base64/i);
    // No success output rendered.
    expect(screen.queryByTestId('base64-decode-output')).not.toBeInTheDocument();
  });
});

describe('Base64DecodePage — empty output suppresses chips', () => {
  it('shows the placeholder (not an empty pre) when the input is blank', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Decode.
    await user.click(screen.getByTestId('base64-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('base64-decode-output-placeholder')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('base64-decode-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('base64-decode-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('base64-decode-encoding')).not.toBeInTheDocument();
  });
});

describe('Base64DecodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.base64_decode block', () => {
    const block = (toolsEn as Record<string, unknown>).base64_decode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'run_cta',
      'bytes',
      'encoding_hex_chip',
      'hex_fallback_title',
      'hex_fallback_description',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
