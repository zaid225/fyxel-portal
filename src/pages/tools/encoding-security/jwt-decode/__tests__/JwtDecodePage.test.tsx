// Smoke tests for the JWT Decode page (TOOL-encoding_security.jwt_decode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.jwt_decode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 16 shipped tools (7 text + 5 json_data + 4
//      encoding_security: base64_encode, base64_decode, url_encode,
//      url_decode). `>= 16` assertion stays forward-compatible.
//   2. Header renders with the tool name from the shell ("JWT Decoder",
//      level-1 heading).
//   3. Happy path through the rendered UI: the canonical hand-crafted
//      JWT from `encoding_security-runner.test.ts:161` decodes through
//      the page surface. Pins the **2-output-panel UX convention** —
//      header `<pre>` shows `"alg": "HS256"`, payload `<pre>` shows
//      `"sub": "42"` and `"name": "Alice"`, signature inline block shows
//      the raw base64url segment, unverified-note Alert visible,
//      duration chip visible.
//   4. VALIDATION_FAILED page-level surfaces:
//        a. Malformed payload base64 — `eyJhbGciOiJIUzI1NiJ9.notvalidbase64payload!@#.sig`
//           has a parseable header but the payload contains characters
//           (`!@#`) that aren't valid base64. The runner re-wraps the
//           atob error as `ValidationError('Invalid JWT payload: Invalid
//           base64 input')` → VALIDATION_FAILED → destructive Alert. No
//           output Cards render.
//        b. Empty token — clicking Decode with a blank input runs the
//           runner, which produces a single-segment split (length 1) and
//           fails the 3-segment check. VALIDATION_FAILED → error Alert.
//           This pins the convention that empty input on this tool is
//           the ERROR branch (unlike url_decode where empty is success).
//   5. Runner-direct contract pins (2 tests via `getRunner(...)`):
//        a) Happy path: the canonical token returns `ok: true` with
//           `outputs.header.alg === 'HS256'` and `outputs.payload.sub === '42'`.
//           Pins that the runner returns parsed JSON values (not strings)
//           for `header` and `payload` — the page's `readJson` helper
//           depends on this.
//        b) 2-segment token (`'a.b'`) returns ok=false, errorCode is
//           VALIDATION_FAILED, errorMessage contains
//           "3 dot-separated segments". Pins the runner's segment-count
//           guard (which the page surfaces through the same
//           VALIDATION_FAILED selector as the JSON-parse errors).
//   6. Locale parity: `tools.jwt_decode` exposes every key the page
//      reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JwtDecodePage from '@/pages/tools/encoding-security/jwt-decode/JwtDecodePage';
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
  id: 'encoding_security.jwt_decode',
  slug: 'jwt-decode',
  category_id: 'cat_encoding_security',
  name: 'JWT Decoder',
  description_md: 'Decode JWT header/payload (no verify).',
  input_type: 'form',
  output_type: 'json',
  plan_gate: 'free',
  metadata: null,
  sort_order: 32,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

// Canonical fixture — hand-crafted JWT pinned in
// `encoding_security-runner.test.ts:161` so this smoke test stays in
// lockstep with the runner's contract.
//   header  = {"alg":"HS256"}
//   payload = {"sub":"42","name":"Alice"}
//   sig     = SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c (raw base64url)
const CANONICAL_JWT =
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI0MiIsIm5hbWUiOiJBbGljZSJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/jwt-decode']}>
        <JwtDecodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JwtDecodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.jwt_decode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.jwt_decode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['json_data.csv_to_json']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.base64_decode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_decode']).toBeDefined();
    // 7 text + 5 json_data + 5 encoding_security = 17 after this ship.
    // Assert >= 16 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(16);
  });
});

describe('JwtDecodePage — header', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /JWT Decoder/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });
});

describe('JwtDecodePage — happy path', () => {
  it('decodes the canonical JWT into header + payload + signature panels', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `{` `[` `(` as keyboard descriptor
    // sequences. JWTs only contain base64url chars + `.`, but mirror the
    // url_decode convention and use the synthetic change event so the
    // raw string lands verbatim.
    const input = (await screen.findByTestId('jwt-decode-token')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: CANONICAL_JWT } });

    await user.click(screen.getByTestId('jwt-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('jwt-decode-header-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Header panel — pretty-printed JSON contains the alg claim.
    const headerText = screen.getByTestId('jwt-decode-header-output').textContent ?? '';
    expect(headerText).toContain('"alg"');
    expect(headerText).toContain('"HS256"');

    // Payload panel — both claims visible.
    const payloadText = screen.getByTestId('jwt-decode-payload-output').textContent ?? '';
    expect(payloadText).toContain('"sub"');
    expect(payloadText).toContain('"42"');
    expect(payloadText).toContain('"name"');
    expect(payloadText).toContain('"Alice"');

    // Signature inline block — raw base64url segment.
    const sigText = screen.getByTestId('jwt-decode-signature-output').textContent ?? '';
    expect(sigText).toContain('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c');

    // Load-bearing disclaimer — the unverified-note Alert is the convention
    // that distinguishes this tool from a verifier. It must render on
    // every successful decode.
    expect(screen.getByTestId('jwt-decode-unverified-note')).toBeInTheDocument();

    // Duration chip lives on the payload panel (per the 2-output-panel
    // convention this ship establishes — only ONE duration chip even
    // when there are multiple output panels).
    expect(screen.getByTestId('jwt-decode-duration')).toBeInTheDocument();
  });
});

describe('JwtDecodePage — VALIDATION_FAILED path', () => {
  it('renders the destructive Alert when the JWT has malformed base64 in the payload segment', async () => {
    const user = userEvent.setup();
    renderPage();

    // Parseable header + malformed payload (`!@#` aren't valid base64).
    // The runner re-wraps the atob error as `ValidationError('Invalid
    // JWT payload: Invalid base64 input')` → dispatcher surfaces it as
    // `errorCode: 'VALIDATION_FAILED'`.
    const input = (await screen.findByTestId('jwt-decode-token')) as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: { value: 'eyJhbGciOiJIUzI1NiJ9.notvalidbase64payload!@#.sig' },
    });

    await user.click(screen.getByTestId('jwt-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('jwt-decode-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Success-branch panels MUST NOT render — the page's error branch
    // is exclusive with the success branch.
    expect(screen.queryByTestId('jwt-decode-header-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('jwt-decode-payload-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('jwt-decode-unverified-note')).not.toBeInTheDocument();
  });

  it('renders the destructive Alert when the user clicks Decode with an empty token', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Decode. The runner
    // accepts empty string via `requireString` (typeof '' === 'string'),
    // but then the JWT splitter produces a single-element array [''],
    // failing the `length !== 3` guard.
    await user.click(screen.getByTestId('jwt-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('jwt-decode-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // No success-branch panels.
    expect(screen.queryByTestId('jwt-decode-header-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('jwt-decode-payload-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('jwt-decode-signature-output')).not.toBeInTheDocument();
  });
});

describe('JwtDecodePage — runner contract', () => {
  it('runner returns ok=true with parsed header.alg and payload.sub for the canonical JWT', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.jwt_decode',
      inputs: { token: CANONICAL_JWT },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');

    // Pins that the runner returns PARSED JSON VALUES (not strings).
    // The page's `readJson` defensive reader depends on this — it calls
    // `JSON.stringify(value, null, 2)` directly. A future refactor that
    // pre-stringified the JSON inside the runner would break the page
    // by producing double-encoded JSON (`"\"alg\":\"HS256\""`).
    const out = result.outputs as {
      header: { alg: string };
      payload: { sub: string; name: string };
      signature: string;
      verified: boolean;
    };
    expect(out.header.alg).toBe('HS256');
    expect(out.payload.sub).toBe('42');
    expect(out.payload.name).toBe('Alice');
    expect(out.signature).toBe('SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c');
    expect(out.verified).toBe(false);
  });

  it('runner returns VALIDATION_FAILED for a 2-segment token', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.jwt_decode',
      inputs: { token: 'a.b' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    // Pins that the runner's 3-segment guard continues to fire as a
    // ValidationError (not HANDLER_THREW). A future refactor that let the
    // guard escape unwrapped would break the page's error blurb selector
    // (`error_validation` vs `error_unknown`).
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage ?? '').toContain('3 dot-separated segments');
  });
});

describe('JwtDecodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.jwt_decode block', () => {
    const block = (toolsEn as Record<string, unknown>).jwt_decode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'token_label',
      'token_placeholder',
      'token_help',
      'run_cta',
      'header_heading',
      'payload_heading',
      'signature_label',
      'unverified_note',
      'lines_header',
      'lines_payload',
    ]) {
      expect(block).toHaveProperty(k);
    }
    // The unverified-note key is a nested object (title + description).
    const note = block.unverified_note as Record<string, unknown>;
    expect(note).toHaveProperty('title');
    expect(note).toHaveProperty('description');
  });
});
