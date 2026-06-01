// Smoke tests for the Regex Tester page (TOOL-code.regex_tester).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `code.regex_tester` resolves to a mapped
//      lazy page; sits alongside the code-formatter family (html_beautify,
//      css_beautify, sql_format) so the dispatcher can distinguish runners
//      by `tool.runner_key`.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: pattern `\d+` against `abc 123 def 456` with default
//      flags ('g') → 2 match rows surfaced, each match text rendered.
//   4. Output chips: count, flags-echo, bytes, duration chips visible
//      after a successful run.
//   5. Capture groups: `(\w+)=(\d+)` against `a=1 b=2` → 2 matches, each
//      with TWO positional groups shown; the per-match `groups` testid is
//      present.
//   6. Named groups: `(?<year>\d{4})-(?<month>\d{2})` against `2026-05`
//      → 1 match, named-groups block surfaces both `year` and `month`.
//   7. Drop-the-g flag: pattern `\d+` against `1 2 3` with flags '' → ONE
//      match row (first only). Pins the runner's globalFlag branch.
//   8. Zero-match success: pattern `xyz` against `abc def` → status
//      success, count chip shows `0`, "no matches" inline note visible,
//      `matches` list NOT rendered. This is NOT an error.
//   9. Empty regex error: page click with `regex=''` → runner returns
//      `VALIDATION_FAILED`, error alert visible, placeholder output panel
//      still rendered (not a stale prior output).
//  10. Empty text error: runner-direct with `regex='\\d+'` and `text=''` →
//      `VALIDATION_FAILED`. Pins the `requireString(inputs, 'text')` contract.
//  11. Invalid pattern error: runner-direct with `regex='(', text='x'` →
//      `VALIDATION_FAILED` with message containing "Invalid regex".
//  12. Pre-first-run state: placeholder visible, chips/matches absent
//      before Test is clicked.
//  13. Locale parity: `tools.regex_tester` exposes every key the page
//      reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RegexTesterPage from '@/pages/tools/code/regex-tester/RegexTesterPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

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
  id: 'cat_code',
  slug: 'code',
  name: 'Code & Dev Tools',
  icon: 'Code2',
  description: 'Formatters, minifiers, references, schema/type generators.',
  sort_order: 40,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'code.regex_tester',
  slug: 'regex-tester',
  category_id: 'cat_code',
  name: 'Regex Tester',
  description_md: 'Live regex matching with capture groups.',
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
      <MemoryRouter initialEntries={['/tools/code/regex-tester']}>
        <RegexTesterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('RegexTesterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['code.regex_tester']).toBeDefined();
    expect(getShippedToolPage('code.regex_tester')).toBeDefined();
    expect(getShippedToolPage('code.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior code-formatter family members (html_beautify, css_beautify, sql_format)', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.css_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.sql_format']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.regex_tester']).toBeDefined();
    // After this ship: at least 32 shipped pages (was 31; this adds 1).
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(32);
  });
});

describe('RegexTesterPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Regex Tester/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('returns two matches for /\\d+/g against "abc 123 def 456"', async () => {
    const user = userEvent.setup();
    renderPage();

    const pattern = (await screen.findByTestId('regex-tester-pattern')) as HTMLTextAreaElement;
    fireEvent.change(pattern, { target: { value: '\\d+' } });
    const text = screen.getByTestId('regex-tester-text') as HTMLTextAreaElement;
    fireEvent.change(text, { target: { value: 'abc 123 def 456' } });

    await user.click(screen.getByTestId('regex-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('regex-tester-matches')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('regex-tester-match-0')).toBeInTheDocument();
    expect(screen.getByTestId('regex-tester-match-1')).toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-match-2')).not.toBeInTheDocument();
    // The match text is rendered verbatim in each row.
    expect(screen.getByTestId('regex-tester-match-0').textContent).toContain('123');
    expect(screen.getByTestId('regex-tester-match-1').textContent).toContain('456');
  });

  it('surfaces count, flags-echo, bytes, and duration chips after a successful run', async () => {
    const user = userEvent.setup();
    renderPage();

    fireEvent.change(screen.getByTestId('regex-tester-pattern'), {
      target: { value: '\\d+' },
    });
    fireEvent.change(screen.getByTestId('regex-tester-text'), {
      target: { value: 'abc 1 def 2' },
    });
    await user.click(screen.getByTestId('regex-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('regex-tester-matches')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('regex-tester-count')).toBeInTheDocument();
    expect(screen.getByTestId('regex-tester-flags-chip')).toBeInTheDocument();
    expect(screen.getByTestId('regex-tester-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('regex-tester-duration')).toBeInTheDocument();
    // Flags-echo defaults to 'g'.
    expect(screen.getByTestId('regex-tester-flags-chip').textContent).toContain('g');
  });
});

describe('RegexTesterPage — capture groups', () => {
  it('surfaces two positional groups per match for /(\\w+)=(\\d+)/g', async () => {
    const user = userEvent.setup();
    renderPage();

    fireEvent.change(screen.getByTestId('regex-tester-pattern'), {
      target: { value: '(\\w+)=(\\d+)' },
    });
    fireEvent.change(screen.getByTestId('regex-tester-text'), {
      target: { value: 'a=1 b=2' },
    });
    await user.click(screen.getByTestId('regex-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('regex-tester-matches')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('regex-tester-match-0-groups')).toBeInTheDocument();
    expect(screen.getByTestId('regex-tester-match-1-groups')).toBeInTheDocument();
    const m0 = screen.getByTestId('regex-tester-match-0-groups').textContent ?? '';
    expect(m0).toContain('a');
    expect(m0).toContain('1');
    const m1 = screen.getByTestId('regex-tester-match-1-groups').textContent ?? '';
    expect(m1).toContain('b');
    expect(m1).toContain('2');
  });

  it('surfaces named groups (year, month) for /(?<year>\\d{4})-(?<month>\\d{2})/', async () => {
    const user = userEvent.setup();
    renderPage();

    fireEvent.change(screen.getByTestId('regex-tester-pattern'), {
      target: { value: '(?<year>\\d{4})-(?<month>\\d{2})' },
    });
    fireEvent.change(screen.getByTestId('regex-tester-text'), {
      target: { value: '2026-05' },
    });
    await user.click(screen.getByTestId('regex-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('regex-tester-matches')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('regex-tester-match-0-named')).toBeInTheDocument();
    const named = screen.getByTestId('regex-tester-match-0-named').textContent ?? '';
    expect(named).toContain('year');
    expect(named).toContain('2026');
    expect(named).toContain('month');
    expect(named).toContain('05');
  });
});

describe('RegexTesterPage — flags contract', () => {
  it('runner returns ALL matches with the g flag', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'code.regex_tester',
      inputs: { regex: '\\d+', flags: 'g', text: '1 2 3' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.count).toBe(3);
  });

  it('runner returns only the FIRST match without the g flag', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');

    const result = await runner!.run({
      toolId: 'code.regex_tester',
      inputs: { regex: '\\d+', flags: '', text: '1 2 3' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.count).toBe(1);
  });
});

describe('RegexTesterPage — zero-match success', () => {
  it('renders count=0 and a "no matches" note without an error alert', async () => {
    const user = userEvent.setup();
    renderPage();

    fireEvent.change(screen.getByTestId('regex-tester-pattern'), {
      target: { value: 'xyz' },
    });
    fireEvent.change(screen.getByTestId('regex-tester-text'), {
      target: { value: 'abc def' },
    });
    await user.click(screen.getByTestId('regex-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('regex-tester-no-matches')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // No error alert.
    expect(screen.queryByTestId('regex-tester-error')).not.toBeInTheDocument();
    // The matches list is NOT rendered when there are zero hits.
    expect(screen.queryByTestId('regex-tester-matches')).not.toBeInTheDocument();
    // Count chip shows '0' (the plural form has "0 matches").
    expect(screen.getByTestId('regex-tester-count').textContent).toContain('0');
  });
});

describe('RegexTesterPage — error contract', () => {
  it('shows an error alert when regex is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave regex empty, supply text — the runner requires both.
    fireEvent.change(screen.getByTestId('regex-tester-text'), {
      target: { value: 'abc' },
    });

    await user.click(screen.getByTestId('regex-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('regex-tester-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(
      screen.getByTestId('regex-tester-output-placeholder'),
    ).toBeInTheDocument();
  });

  it('runner returns VALIDATION_FAILED when the required text input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.regex_tester',
      inputs: { regex: '\\d+' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner returns VALIDATION_FAILED for an invalid regex syntax', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.regex_tester',
      inputs: { regex: '(', text: 'x' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect((result.errorMessage ?? '').toLowerCase()).toContain('invalid regex');
  });
});

describe('RegexTesterPage — pre-first-run placeholder', () => {
  it('shows the placeholder before Test is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('regex-tester-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-matches')).not.toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-count')).not.toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-flags-chip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-duration')).not.toBeInTheDocument();
    expect(screen.queryByTestId('regex-tester-no-matches')).not.toBeInTheDocument();
  });
});

describe('RegexTesterPage — locale parity', () => {
  it('exposes every key the page reads from tools.regex_tester', () => {
    const block = (toolsEn as Record<string, unknown>).regex_tester as Record<
      string,
      unknown
    >;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'regex_label',
      'regex_placeholder',
      'regex_help',
      'flags_label',
      'flags_placeholder',
      'flags_help',
      'text_label',
      'text_placeholder',
      'text_help',
      'run_cta',
      'count',
      'flags_chip',
      'bytes',
      'match_index',
      'groups_label',
      'named_label',
      'group_undefined',
      'no_matches',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
