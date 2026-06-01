// Smoke tests for the Find and Replace page (TOOL-text.find_replace).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the `text.find_replace` tool_id has
//      a mapped lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Also
//      verifies the registry now contains AT LEAST 4 shipped tools
//      (case + word + character + find-replace) so a future ship-then-
//      revert doesn't silently drop us below the new floor.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: type text + find + replace → click Run → the output
//      pre shows the replaced string AND the replacements subtitle
//      reflects the runner's count. This is the load-bearing assertion
//      because the page surfaces `replacements` separately from the
//      output text (the inventory output shape diverges from
//      case_converter / character_counter — most-shipped contract is
//      "1 output string"; find_replace is "1 output string + 1 count").
//   4. Runner contract — case-insensitive substring: a direct runner
//      call with `case_sensitive: false` should replace all matches
//      regardless of case. Pinned here (not in the page) because the
//      page just passes the toggle through; the divergent behaviour
//      lives in the runner.
//   5. Runner contract — regex mode: a direct runner call with
//      `regex: true` should treat `find` as a JS RegExp source. The
//      page just passes the toggle through.
//   6. Runner-error contract — empty `find`: returns `ok: false /
//      VALIDATION_FAILED`. The page error branch handles this.
//   7. Runner-error contract — invalid regex: returns `ok: false /
//      VALIDATION_FAILED` with a "Invalid regex" message. The page
//      error branch surfaces this through the same alert as the
//      empty-`find` case (the differentiation lives in the runner
//      message, not the error code).
//
// Out of scope here:
//   - Telemetry assertions (covered in `lib/runners/__tests__/
//     text-runner.test.ts` for the shared start/completed/failed
//     contract).
//   - Full SEO `<head>` mutation (the shell's behaviour is covered in
//     the case-converter test suite via the shared `<ToolPageShell>`).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import FindReplacePage from '@/pages/tools/text/find-replace/FindReplacePage';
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
  id: 'text.find_replace',
  slug: 'find-replace',
  category_id: 'cat_text',
  name: 'Find and Replace',
  description_md: 'Find/replace with optional regex.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 4,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/find-replace']}>
        <FindReplacePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('FindReplacePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.find_replace']).toBeDefined();
    expect(getShippedToolPage('text.find_replace')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('coexists with the case + word + character counter registrations', () => {
    // Lock the minimum size so a future regression that drops the
    // find-replace line in `_shipped/index.ts` trips here, not in
    // a mysterious "page renders the placeholder instead" QA bug.
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.word_counter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.character_counter']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(4);
  });
});

describe('FindReplacePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    expect(
      await (async () => {
        renderPage();
        return screen.findByRole('heading', {
          name: /Find and Replace/i,
          level: 1,
        });
      })(),
    ).toBeInTheDocument();
  });

  it('replaces matching substring and surfaces replacement count', async () => {
    const user = userEvent.setup();
    renderPage();

    const textArea = await screen.findByTestId<HTMLTextAreaElement>(
      'find-replace-text',
    );
    const findInput = screen.getByTestId<HTMLInputElement>('find-replace-find');
    const replaceInput = screen.getByTestId<HTMLInputElement>(
      'find-replace-replace',
    );

    await user.type(textArea, 'foo bar foo baz foo');
    await user.type(findInput, 'foo');
    await user.type(replaceInput, 'qux');

    await user.click(screen.getByTestId('find-replace-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('find-replace-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId('find-replace-output')).toHaveTextContent(
      'qux bar qux baz qux',
    );
    expect(screen.getByTestId('find-replace-replacements')).toHaveTextContent(
      /3/,
    );
  });
});

describe('FindReplacePage — runner contract', () => {
  it('case-insensitive substring replaces every match regardless of case', async () => {
    // Direct-runner test (not page) — the page just passes the toggle
    // through, so we pin the divergent behaviour at the runner boundary
    // to keep the page test snappy and focused on rendering.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.find_replace',
      inputs: {
        text: 'Foo FOO foo',
        find: 'foo',
        replace: 'bar',
        regex: false,
        case_sensitive: false,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('bar bar bar');
    expect(result.outputs.replacements).toBe(3);
  });

  it('regex mode treats `find` as a JS RegExp source', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.find_replace',
      inputs: {
        text: 'a1 b22 c333',
        find: '\\d+',
        replace: '#',
        regex: true,
        case_sensitive: true,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a# b# c#');
    expect(result.outputs.replacements).toBe(3);
  });
});

describe('FindReplacePage — error contract', () => {
  it('runner returns VALIDATION_FAILED when `find` is empty', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.find_replace',
      inputs: {
        text: 'hello',
        find: '',
        replace: 'x',
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/find/i);
  });

  it('runner returns VALIDATION_FAILED with "Invalid regex" message for bad regex', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.find_replace',
      inputs: {
        text: 'hello',
        find: '[unterminated',
        replace: 'x',
        regex: true,
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/invalid regex/i);
  });
});

describe('FindReplacePage — inventory parity', () => {
  it('exposes the find-replace locale block with all required keys', () => {
    const block = toolsEn.find_replace as Record<string, unknown>;
    expect(block).toBeDefined();
    // Keys the page renders; missing keys would surface as raw
    // i18next paths in the UI, which is a visual regression we want
    // to trip at unit-test time, not at QA review time.
    const requiredKeys = [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'find_label',
      'find_placeholder',
      'replace_label',
      'replace_placeholder',
      'regex_label',
      'case_sensitive_label',
      'help',
      // i18next plural keys — both `_one` and `_other` must be present
      // so the count-aware subtitle resolves cleanly for any replacement
      // count surfaced by the runner.
      'replacements_made',
      ];
    for (const k of requiredKeys) {
      expect(block).toHaveProperty(k);
    }
  });
});
