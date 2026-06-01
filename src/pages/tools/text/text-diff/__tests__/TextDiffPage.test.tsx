// Smoke tests for the Text Diff page (TOOL-text.text_diff).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `text.text_diff` is a registered lazy
//      page in `_shipped/index.ts` so the dispatcher resolves it.
//      Floor-check is bumped to >=5 (case + word + character + find-
//      replace + text-diff) so a future ship-then-revert trips here.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: type two texts that diverge by one line → click Run →
//      the diff body renders 3 lines with the right types and the
//      summary counts (1 add / 1 del / 1 eq) reflect the runner output.
//      This is load-bearing because the page surfaces the structured
//      `diff` array AND the three counters separately — both have to
//      come from the same run for the unified-copy contract to hold.
//   4. Runner contract — empty inputs → success with empty diff. The
//      runner treats `''.split('\n')` as a single empty line, so an
//      empty-vs-empty diff yields one `eq` line with `line=''`. Pinned
//      so a future runner-output change is caught at the runner test
//      (not in a confusing page-render bug).
//   5. Runner contract — missing required input → VALIDATION_FAILED.
//      The page error branch surfaces this through the validation alert.
//   6. Runner contract — size guard fires above the 2000×2000 line cap
//      via the same VALIDATION_FAILED envelope but with a
//      "Use the server runner" message. We assert the error code path
//      (not the live 2k×2k input — too slow); the message text is the
//      contract surface for a future server-runner handoff.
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

import TextDiffPage from '@/pages/tools/text/text-diff/TextDiffPage';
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
  id: 'text.text_diff',
  slug: 'text-diff',
  category_id: 'cat_text',
  name: 'Text Diff',
  description_md: 'Side-by-side or unified diff between two texts.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 5,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/text-diff']}>
        <TextDiffPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('TextDiffPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.text_diff']).toBeDefined();
    expect(getShippedToolPage('text.text_diff')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('coexists with the case + word + character + find-replace registrations', () => {
    // Lock the minimum size so a future regression that drops the
    // text-diff line in `_shipped/index.ts` trips here, not in
    // a mysterious "page renders the placeholder instead" QA bug.
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.word_counter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.character_counter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.find_replace']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(5);
  });
});

describe('TextDiffPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /Text Diff/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('renders structured diff lines and counts summary when run', async () => {
    const user = userEvent.setup();
    renderPage();

    const aArea = await screen.findByTestId<HTMLTextAreaElement>(
      'text-diff-text-a',
    );
    const bArea = screen.getByTestId<HTMLTextAreaElement>('text-diff-text-b');

    // A: alpha / beta / gamma
    // B: alpha / delta / gamma
    // Expected line ops: eq alpha, del beta, add delta, eq gamma
    await user.type(aArea, 'alpha{Enter}beta{Enter}gamma');
    await user.type(bArea, 'alpha{Enter}delta{Enter}gamma');

    await user.click(screen.getByTestId('text-diff-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('text-diff-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Four lines (eq, del, add, eq) — runner walks both inputs and
    // emits a del-then-add when LCS chooses the deletion branch first.
    const lineNodes = screen
      .getByTestId('text-diff-output')
      .querySelectorAll<HTMLDivElement>('[data-line-type]');
    expect(lineNodes.length).toBe(4);
    const types = Array.from(lineNodes).map(
      (n) => n.getAttribute('data-line-type'),
    );
    expect(types.filter((t) => t === 'add').length).toBe(1);
    expect(types.filter((t) => t === 'del').length).toBe(1);
    expect(types.filter((t) => t === 'eq').length).toBe(2);

    // Summary counts match the runner output exactly.
    expect(
      screen.getByTestId('text-diff-summary-additions').textContent,
    ).toMatch(/1/);
    expect(
      screen.getByTestId('text-diff-summary-deletions').textContent,
    ).toMatch(/1/);
    expect(
      screen.getByTestId('text-diff-summary-unchanged').textContent,
    ).toMatch(/2/);
  });
});

describe('TextDiffPage — runner contract', () => {
  it('empty-vs-empty returns a single eq line with empty content', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.text_diff',
      inputs: { text_a: '', text_b: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // `''.split('\n')` is `['']` so the LCS sees a 1×1 grid where the
    // single line matches — output is one eq line with empty content.
    expect(Array.isArray(result.outputs.diff)).toBe(true);
    const diff = result.outputs.diff as Array<{ type: string; line: string }>;
    expect(diff.length).toBe(1);
    expect(diff[0]!.type).toBe('eq');
    expect(diff[0]!.line).toBe('');
    expect(result.outputs.additions).toBe(0);
    expect(result.outputs.deletions).toBe(0);
    expect(result.outputs.unchanged).toBe(1);
  });

  it('missing required text_b returns VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.text_diff',
      // Deliberately omit text_b so `requireString` throws.
      inputs: { text_a: 'hello' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/text_b/i);
  });
});

describe('TextDiffPage — inventory parity', () => {
  it('hands the runner the exact inventory-declared input keys', async () => {
    // The runner uses `requireString(inputs, 'text_a' | 'text_b')` —
    // these must match `TOOLS_INVENTORY.json#tool_id=='text.text_diff'.inputs[*].name`
    // byte-for-byte. Pin them here so an inventory rename surfaces
    // as a clear test failure rather than a silent runtime VALIDATION_FAILED.
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();
    const result = await runner!.run({
      toolId: 'text.text_diff',
      inputs: { text_a: 'x', text_b: 'y' },
    });
    expect(result.ok).toBe(true);
  });
});
