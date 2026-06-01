// Smoke tests for the Text to Slug page (TOOL-text.text_to_slug).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `text.text_to_slug` is registered and
//      `getShippedToolPage()` resolves it; the registry is now at
//      AT LEAST 6 entries so a future ship-then-revert can't silently
//      drop the line.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: type "Hello World" → debounce window elapses →
//      output panel shows "hello-world" (default separator).
//   4. Separator variant — runner contract: passing `separator: '_'` to
//      the runner produces an underscore-joined slug. Driven at the
//      runner boundary (not the page) so we don't have to fight the
//      page's two-input debounce coalescer.
//   5. Accent / diacritic stripping — runner contract: "Héllo Wörld"
//      → "hello-world". The NFKD + combining-mark strip is the
//      load-bearing behaviour for this tool (it's why URL-slug tools
//      exist as a category) so we pin it explicitly.
//   6. Runner error contract: invoking with no `text` returns
//      `{ ok: false, errorCode: 'VALIDATION_FAILED' }` — the page's
//      error branch handles VALIDATION_FAILED correctly.
//   7. Inventory parity: the locale file's `text_to_slug` namespace
//      carries the keys the page reads.
//
// Out of scope here:
//   - Telemetry assertions (covered in `text-runner.test.ts`).
//   - Full SEO `<head>` mutation (covered via `<ToolPageShell>` in the
//     case-converter test suite).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TextToSlugPage from '@/pages/tools/text/text-to-slug/TextToSlugPage';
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
  id: 'cat_text',
  slug: 'text',
  name: 'Text Tools',
  icon: 'Type',
  description: 'Text manipulation utilities.',
  sort_order: 10,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'text.text_to_slug',
  slug: 'text-to-slug',
  category_id: 'cat_text',
  name: 'Text to Slug',
  description_md: 'Convert text to URL-safe slug.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 6,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/text-to-slug']}>
        <TextToSlugPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('TextToSlugPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.text_to_slug']).toBeDefined();
    expect(getShippedToolPage('text.text_to_slug')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior text-* registrations', () => {
    // Lock the minimum size so a future regression that drops the
    // text-to-slug line in `_shipped/index.ts` trips here, not in a
    // "page renders the placeholder instead" QA bug. Six shipped
    // entries as of this iteration (case_converter / word_counter /
    // character_counter / find_replace / text_diff / text_to_slug).
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.word_counter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.character_counter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.find_replace']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.text_diff']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(6);
  });
});

describe('TextToSlugPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Text to Slug/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('slugifies typed input with the default hyphen separator after debounce', async () => {
    // Real timers — the runner's await + telemetry stack doesn't play
    // nicely with vi.useFakeTimers() (awaited promise chain stalls).
    // Debounce window is 300ms so each waitFor budget covers it.
    const user = userEvent.setup();
    renderPage();

    const textarea = await screen.findByTestId<HTMLTextAreaElement>(
      'text-to-slug-text',
    );
    await user.type(textarea, 'Hello World');

    await waitFor(
      () => {
        expect(screen.getByTestId('text-to-slug-output')).toHaveTextContent(
          'hello-world',
        );
      },
      { timeout: 2000 },
    );
    // Copy button becomes enabled once a slug is rendered.
    expect(screen.getByTestId('text-to-slug-copy')).not.toBeDisabled();
  });
});

describe('TextToSlugPage — runner contract', () => {
  it('honours a custom separator', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.text_to_slug',
      inputs: { text: 'Hello World', separator: '_' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { slug: string }).slug).toBe('hello_world');
  });

  it('strips accents and diacritics via NFKD normalization', async () => {
    // Load-bearing behaviour: 'Héllo Wörld' → 'hello-world'. NFKD
    // decomposes 'é' / 'ö' into base + combining-mark, then the
    // combining-mark regex strips the diacritic. Catching a regression
    // here means the slug stays URL-safe even when users paste names /
    // titles with accented characters (Café / Mañana / München / …).
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_to_slug',
      inputs: { text: 'Héllo Wörld' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs as { slug: string }).slug).toBe('hello-world');
  });

  it('returns VALIDATION_FAILED when text is missing', async () => {
    // End-to-end render of the error alert lands in Playwright; here we
    // just pin the runner contract the page's error branch reads.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_to_slug',
      inputs: {}, // missing `text`
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text/);
  });
});

describe('TextToSlugPage — inventory parity', () => {
  it('exposes all required locale keys', () => {
    const ns = (toolsEn as Record<string, Record<string, unknown>>)
      .text_to_slug;
    expect(ns).toBeDefined();
    for (const key of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'separator_label',
      'separator_help',
      'help',
    ]) {
      expect(ns).toHaveProperty(key);
    }
  });
});
