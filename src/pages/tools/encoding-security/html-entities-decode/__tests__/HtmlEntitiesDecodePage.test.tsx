// Smoke tests for the HTML Entities Decode page (TOOL-encoding_security.html_entities_decode).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `encoding_security.html_entities_decode`
//      tool_id has a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Coexists with
//      the prior 18 shipped tools (7 text + 5 json_data + 6
//      encoding_security incl. html_entities_encode). Assert >= 18 to stay
//      forward-compatible with concurrent ships.
//   2. Header renders with the tool name from the shell.
//   3. Happy path — `&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;` →
//      Decode → `<script>alert("x")</script>`. Duration + length chips
//      both visible. Pins the page→runner wiring + the canonical
//      named-entity decoding for the dangerous-five at the page surface.
//   4. Mixed reference pin — input
//      `&amp; &#65; &#x42; &apos; &nbsp; &unknown;` →
//      `& A B '   &unknown;`. Pins all three reference forms
//      (named / decimal / hex) and the non-destructive pass-through for
//      unknown named entities — the contract guarantee that decode never
//      eats content. Runner-direct so the test stays tight on the
//      contract surface.
//   5. Asymmetric `&apos;` acceptance — decoding `&apos;` yields `'`
//      even though the encoder writes `&#39;`. Locks the documented
//      accept-set-is-superset-of-emit-set decision so a future runner
//      refactor that tightens the decoder symmetric with the encoder is
//      caught at the contract surface, not in production.
//   6. Empty-input branch (page-level): click Run with empty input →
//      placeholder visible, no `<pre>`, no chips. Pins the page's
//      `length > 0` guard, mirroring the encode page.
//   7. Locale parity: `tools.html_entities_decode` exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HtmlEntitiesDecodePage from '@/pages/tools/encoding-security/html-entities-decode/HtmlEntitiesDecodePage';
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
  id: 'encoding_security.html_entities_decode',
  slug: 'html-entities-decode',
  category_id: 'cat_encoding_security',
  name: 'HTML Entities Decode',
  description_md: 'Decode HTML entities to chars.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 50,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/html-entities-decode']}>
        <HtmlEntitiesDecodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('HtmlEntitiesDecodePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.html_entities_decode']).toBeDefined();
    expect(getShippedToolPage('encoding_security.html_entities_decode')).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_encode']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.html_entities_encode']).toBeDefined();
    // 7 text + 5 json_data + 6 encoding_security (incl. html_entities_encode)
    // + this ship = 19. Assert >= 18 to stay forward-compatible with
    // concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(18);
  });
});

describe('HtmlEntitiesDecodePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /HTML Entities Decode/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('decodes `&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;` to the original markup', async () => {
    const user = userEvent.setup();
    renderPage();

    // Use the synthetic change event for the same reason the encode page
    // does — `userEvent.type` interprets `{`/`(`/`"` etc as keyboard
    // descriptors. Mirrors UrlEncodePage / Base64DecodePage convention.
    const input = (await screen.findByTestId(
      'html-entities-decode-input',
    )) as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: { value: '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;' },
    });

    await user.click(screen.getByTestId('html-entities-decode-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('html-entities-decode-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Pins all three of `&lt;` → `<`, `&gt;` → `>`, `&quot;` → `"` at
    // the page surface.
    expect(screen.getByTestId('html-entities-decode-output').textContent).toBe(
      '<script>alert("x")</script>',
    );
    expect(screen.getByTestId('html-entities-decode-duration')).toBeInTheDocument();
    const lengthChip = screen.getByTestId('html-entities-decode-length').textContent ?? '';
    expect(lengthChip).toContain(
      `${'<script>alert("x")</script>'.length} characters`,
    );
  });
});

describe('HtmlEntitiesDecodePage — runner contract', () => {
  it('decodes named, decimal, and hex references; passes unknown through unchanged', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('string-escape');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.html_entities_decode',
      inputs: { text: '&amp; &#65; &#x42; &apos; &nbsp; &unknown;' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // - `&amp;` → `&`              (named)
    // - `&#65;` → `A`              (decimal)
    // - `&#x42;` → `B`             (hex)
    // - `&apos;` → `'`             (named — accepted on the decode side
    //                                even though the encoder emits `&#39;`)
    // - `&nbsp;` → ` `        (named — U+00A0 NO-BREAK SPACE)
    // - `&unknown;` → `&unknown;`  (unknown named entity, passes through
    //                                unchanged — the non-destructive
    //                                contract)
    expect(result.outputs.text).toBe("& A B '   &unknown;");
  });

  it('decodes `&apos;` even though the encoder canonicalises to `&#39;`', async () => {
    // Asymmetry pin: the decoder accepts `&apos;` as a synonym for `'`
    // even though the encoder writes `&#39;`. Locks the documented
    // accept-set-is-superset-of-emit-set decision so a future runner
    // refactor that tightens decode symmetric with encode (and breaks
    // XML / older-HTML input ingestion) is caught at the contract.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('string-escape');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'encoding_security.html_entities_decode',
      inputs: { text: 'it&apos;s' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe("it's");
  });
});

describe('HtmlEntitiesDecodePage — empty output suppresses chips', () => {
  it('shows the placeholder (not an empty pre) when the input is blank', async () => {
    const user = userEvent.setup();
    renderPage();

    // Don't touch the input — it starts blank. Click Decode.
    await user.click(screen.getByTestId('html-entities-decode-run'));

    await waitFor(
      () => {
        expect(
          screen.getByTestId('html-entities-decode-output-placeholder'),
        ).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.queryByTestId('html-entities-decode-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('html-entities-decode-length')).not.toBeInTheDocument();
  });
});

describe('HtmlEntitiesDecodePage — locale parity', () => {
  it('exposes the keys the page reads from the tools.html_entities_decode block', () => {
    const block = (toolsEn as Record<string, unknown>).html_entities_decode as Record<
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
