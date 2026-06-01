// Smoke tests for the HTML Entities Encode page (TOOL-encoding_security.html_entities_encode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.html_entities_encode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists
//      with the prior 17 shipped tools (7 text + 5 json_data + 5
//      encoding_security). Assert >= 17 to stay forward-compatible.
//   2. Header renders with the tool name from the shell.
//   3. Happy path — `<script>alert("x")</script>` → Encode →
//      `&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;`. Duration +
//      length chips both visible. Pins the page→runner wiring + the
//      canonical-entity escapes for `<`, `>`, `"` at the page surface.
//   4. Apostrophe pin — input `it's` → output `it&#39;s`. Locks the
//      documented `&#39;` (numeric) vs `&apos;` (XML-only) decision at
//      the runner-direct surface. The runner-direct path is used here
//      for the same reason url_encode uses it for the URI-mode pin:
//      pinning a single character substitution doesn't need to round-trip
//      through the textarea.
//   5. Empty-input branch (page-level): click Run with empty input →
//      placeholder visible, no `<pre>`, no chips. Pins the page's
//      `length > 0` guard the runner contract depends on. Mirrors
//      UrlEncodePage's empty-output-suppresses-chips test.
//   6. Empty-input runner contract: text='' returns `ok: true` with
//      `outputs.text === ''`. Pins the empty-input-is-SUCCESS contract
//      at the runner surface — distinct from `jwt_decode` where empty
//      input is an ERROR branch.
//   7. Round-trip via the decode runner: encode
//      `<a href="x">It's & "fine"</a>`, then feed the encoded output
//      through `encoding_security.html_entities_decode` (same
//      `string-escape` runner). Result must equal the original string.
//      This is the FIRST cross-tool pin within the string-escape runner —
//      sets the convention for future encode/decode pairs (xml entities,
//      regex escape, etc.) to verify their inverse with a round-trip.
//   8. Locale parity: `tools.html_entities_encode` exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HtmlEntitiesEncodePage from '@/pages/tools/encoding-security/html-entities-encode/HtmlEntitiesEncodePage';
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
  id: 'encoding_security.html_entities_encode',
  slug: 'html-entities-encode',
  category_id: 'cat_encoding_security',
  name: 'HTML Entities Encode',
  description_md: 'Escape HTML special characters.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 40,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/html-entities-encode']}>
        <HtmlEntitiesEncodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('HtmlEntitiesEncodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.html_entities_encode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.html_entities_encode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.jwt_decode']).toBeDefined();
    // 7 text + 5 json_data + 5 encoding_security (incl. jwt_decode) + this
    // ship = 18. Assert >= 17 to stay forward-compatible with concurrent
    // ships landing alongside this one.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(17);
  });
});

describe('HtmlEntitiesEncodePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /HTML Entities Encode/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('encodes `<script>alert("x")</script>` to the canonical-entity form', async () => {
    const user = userEvent.setup();
    renderPage();

    // `userEvent.type` interprets `<` / `"` / `{` etc as keyboard
    // descriptors. Use the synthetic change event so the raw string
    // lands verbatim — mirrors the convention used by UrlEncodePage /
    // Base64EncodePage / CsvToJsonPage.
    const input = (await screen.findByTestId(
      'html-entities-encode-input',
    )) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '<script>alert("x")</script>' } });

    await user.click(screen.getByTestId('html-entities-encode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('html-entities-encode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Canonical-entity form for the dangerous-five test fixture. Pins
    // `<` / `>` / `"` substitutions at the page surface.
    expect(screen.getByTestId('html-entities-encode-output').textContent).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    );
    expect(screen.getByTestId('html-entities-encode-duration')).toBeInTheDocument();
    const lengthChip = screen.getByTestId('html-entities-encode-length').textContent ?? '';
    // The encoded result is 45 chars: 4×`&lt;`(16) + 4×`&gt;`(16) +
    // 2×`&quot;`(12) + `script` + `alert(` + `x` + `/script`
    // = 16 + 16 + 12 + "script"(6) + "alert("(6) + "x"(1) + "/script"(7)
    // wait — recount via the actual produced string:
    //   '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'.length === 49
    // Let runtime do the math — pin via the actual encoded string above.
    expect(lengthChip).toContain(
      `${'&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'.length} characters`,
    );
  });
});

describe('HtmlEntitiesEncodePage — runner contract', () => {
  it("apostrophe escapes as &#39; (numeric), not &apos; (XML-only)", async () => {
    // Apostrophe-pin via the runner-direct path. Locks in the documented
    // `&#39;` vs `&apos;` decision so a future runner refactor that
    // switches to `&apos;` (which is XML-only and breaks older HTML
    // parsers) is caught at the contract surface, not in production.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('string-escape');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: "it's" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('it&#39;s');
  });

  it('runner returns ok=true with empty output for empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('string-escape');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Empty input → empty output. The page suppresses chips + uses the
    // placeholder branch when output is empty — this contract test pins
    // the behavior the page's `length > 0` guard depends on. Distinct
    // from jwt_decode where empty input is an ERROR branch.
    expect(result.outputs.text).toBe('');
  });

  it('round-trips with html_entities_decode (same runner, inverse op)', async () => {
    // First cross-tool pin within the string-escape runner. Sets the
    // convention for future encode/decode pairs (xml entities, regex
    // escape, etc.): verify the inverse with a round-trip so we catch
    // any drift in the canonical-entity choices that would break
    // decode-after-encode.
    const original = '<a href="x">It\'s & "fine"</a>';

    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('string-escape');
    expect(runner).toBeDefined();

    const encoded = await runner!.run({
      toolId: 'encoding_security.html_entities_encode',
      inputs: { text: original },
    });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) throw new Error('expected encode ok=true');

    const decoded = await runner!.run({
      toolId: 'encoding_security.html_entities_decode',
      inputs: { text: encoded.outputs.text as string },
    });
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) throw new Error('expected decode ok=true');

    expect(decoded.outputs.text).toBe(original);
  });
});

describe('HtmlEntitiesEncodePage — empty output suppresses chips', () => {
  it('shows the placeholder (not an empty pre) when the input is blank', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Encode.
    await user.click(screen.getByTestId('html-entities-encode-run'));

    await waitFor(
      () => {
        // After the run resolves, since output is '' the placeholder
        // stays visible.
        expect(
          screen.getByTestId('html-entities-encode-output-placeholder'),
        ).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('html-entities-encode-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('html-entities-encode-length')).not.toBeInTheDocument();
  });
});

describe('HtmlEntitiesEncodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.html_entities_encode block', () => {
    const block = (toolsEn as Record<string, unknown>).html_entities_encode as Record<
      string,
      unknown
    >;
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
