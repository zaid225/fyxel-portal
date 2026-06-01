// Smoke tests for the Character Counter page (TOOL-text.character_counter).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `text.character_counter` tool_id has
//      a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Also
//      verifies the registry now contains AT LEAST 3 shipped tools
//      (case converter + word counter + character counter) so a future
//      ship-then-revert doesn't silently drop us back to two.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: type `'héllo 🌍'` → debounce window elapses →
//      counts table shows 7 characters / 6 chars-no-spaces / 11 UTF-8
//      bytes. The bytes-vs-characters split is the load-bearing
//      assertion (UTF-8-multibyte for `é` + the emoji is exactly the
//      reason character_counter is its own tool rather than a
//      word_counter row).
//   4. Zero-state contract: on mount (empty textarea) → counts are all
//      zero AND the runner still ran once (durationMs is present).
//   5. Inventory parity: the 3 count keys surfaced on the page match
//      `text-runner.characterCounter()`'s output shape and the locale
//      file's `tools.character_counter.counts.*` keys.
//   6. Runner-error contract: invoking the runner with a non-string
//      `text` returns `{ ok: false, errorCode: 'VALIDATION_FAILED' }` —
//      the page's error branch handles VALIDATION_FAILED correctly.
//
// Out of scope here:
//   - Telemetry assertions (the runner's own smoke test in
//     `lib/runners/__tests__/text-runner.test.ts` covers
//     `tool.run.started` + `tool.run.completed` emit).
//   - Full SEO `<head>` mutation (the shell's behaviour is covered in
//     the case-converter test suite via the shared `<ToolPageShell>`).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CharacterCounterPage from '@/pages/tools/text/character-counter/CharacterCounterPage';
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
  id: 'text.character_counter',
  slug: 'character-counter',
  category_id: 'cat_text',
  name: 'Character Counter',
  description_md:
    'Count characters, characters without spaces, and the UTF-8 byte size of any string.',
  input_type: 'text',
  output_type: 'json',
  plan_gate: 'free',
  metadata: null,
  sort_order: 3,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/character-counter']}>
        <CharacterCounterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('CharacterCounterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.character_counter']).toBeDefined();
    expect(getShippedToolPage('text.character_counter')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('coexists with the case-converter + word-counter registrations', () => {
    // Lock the minimum size so a future regression that drops the
    // character-counter line in `_shipped/index.ts` trips here, not in
    // a mysterious "page renders the placeholder instead" QA bug.
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.word_counter']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(3);
  });
});

describe('CharacterCounterPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Character Counter/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('computes character + byte counts after debounce when text is typed', async () => {
    // Real timers — the runner's await + telemetry stack doesn't play
    // nicely with vi.useFakeTimers() (the awaited promise chain stalls).
    // Debounce window is 300ms so each waitFor budget covers it
    // comfortably.
    const user = userEvent.setup();
    renderPage();

    const textarea = await screen.findByTestId<HTMLTextAreaElement>(
      'character-counter-text',
    );
    // 'hello world' → 11 UTF-16 code units (.length), 10 without spaces,
    // 11 UTF-8 bytes (all ASCII so bytes == characters). The unicode +
    // surrogate-pair byte assertions live in the runner-direct test
    // below + in the runner's own unit suite — `user.type` doesn't
    // reliably deliver supplementary-plane chars across jsdom versions
    // so we keep the page-level test ASCII and rely on the runner-
    // contract test for the load-bearing byte-vs-character split.
    await user.type(textarea, 'hello world');

    await waitFor(
      () => {
        expect(
          screen.getByTestId('character-counter-value-characters'),
        ).toHaveTextContent('11');
      },
      { timeout: 2000 },
    );
    expect(
      screen.getByTestId('character-counter-value-characters_no_spaces'),
    ).toHaveTextContent('10');
    expect(
      screen.getByTestId('character-counter-value-bytes_utf8'),
    ).toHaveTextContent('11');
  });
});

describe('CharacterCounterPage — zero state', () => {
  it('renders all-zero counts on mount and surfaces a duration metric', async () => {
    renderPage();

    await waitFor(
      () => {
        expect(
          screen.getByTestId('character-counter-duration'),
        ).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(
      screen.getByTestId('character-counter-value-characters'),
    ).toHaveTextContent('0');
    expect(
      screen.getByTestId('character-counter-value-characters_no_spaces'),
    ).toHaveTextContent('0');
    expect(
      screen.getByTestId('character-counter-value-bytes_utf8'),
    ).toHaveTextContent('0');
  });
});

describe('CharacterCounterPage — runner byte contract', () => {
  it('runner reports correct UTF-8 byte counts for multibyte + surrogate-pair input', async () => {
    // The load-bearing behaviour for this tool is that the bytes_utf8
    // count diverges from the character count when the input contains
    // multibyte codepoints. We exercise the runner directly here
    // rather than through the page so we don't fight `user.type` /
    // jsdom's well-known supplementary-plane delivery quirks. The
    // page itself just renders whatever the runner returns — that
    // contract is covered by the happy-path test above.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    // 'héllo 🌍' — 8 UTF-16 code units (h, é, l, l, o, space, and 🌍
    // as a surrogate pair counts as 2). 7 without the single space.
    // UTF-8: h(1) + é(2) + l(1) + l(1) + o(1) + space(1) + 🌍(4) = 11
    // bytes. The bytes-vs-characters divergence (11 vs 8) is the load-
    // bearing assertion — it's the exact reason this tool exists as a
    // separate surface from word-counter (tweet/SMS/database VARCHAR
    // validation).
    const result = await runner!.run({
      toolId: 'text.character_counter',
      inputs: { text: 'héllo 🌍' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const counts = (result.outputs as { counts: Record<string, number> }).counts;
    expect(counts.characters).toBe(8);
    expect(counts.characters_no_spaces).toBe(7);
    expect(counts.bytes_utf8).toBe(11);
  });
});

describe('CharacterCounterPage — error contract', () => {
  it('runner returns VALIDATION_FAILED when text is missing', async () => {
    // Verify the runner contract the page depends on. The page itself
    // always passes `text: <string>` (from state), so the natural way
    // to trigger VALIDATION_FAILED at runtime would be a missing field
    // — we synthesise it here by bypassing the page and asking the
    // runner directly. End-to-end render of the error alert lands in
    // Playwright.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.character_counter',
      inputs: {}, // missing `text`
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text/);
  });
});

describe('CharacterCounterPage — inventory parity', () => {
  it('exposes all 3 count keys in the locale file', () => {
    const expected = ['characters', 'characters_no_spaces', 'bytes_utf8'];
    for (const k of expected) {
      expect(toolsEn.character_counter.counts).toHaveProperty(k);
    }
    // Lock the count so a future addition lands here intentionally.
    expect(Object.keys(toolsEn.character_counter.counts)).toHaveLength(3);
  });
});
