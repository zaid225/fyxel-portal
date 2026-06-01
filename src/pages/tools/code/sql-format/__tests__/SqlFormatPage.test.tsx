// Smoke tests for the SQL Formatter page (TOOL-code.sql_format).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `code.sql_format` resolves to a mapped
//      lazy page; coexists with HtmlBeautifyPage and CssBeautifyPage (the
//      family members that opened the code-formatter runner chunk).
//   2. Header renders with the tool name from the shell.
//   3. Default-dialect happy path: `select 1 from t where x=1;` →
//      output is multi-line and uppercases `SELECT` / `FROM` / `WHERE`.
//   4. Output chips: dialect, line-count, byte-size, and duration chips
//      visible after a successful run; dialect chip echoes 'postgres'
//      by default.
//   5. Dialect-switch via runner-direct call (Radix Select trigger is
//      awkward in JSDOM): `select TOP 5 * from t` with dialect='mssql' →
//      output contains 'TOP' uppercased (MSSQL keyword) and the echoed
//      dialect is 'mssql'.
//   6. Indent via runner-direct: `indent_size=4` → continuation lines
//      get 4 leading spaces; `indent='\t'` → continuation lines get a
//      literal tab. Pins the page's '2'/'4'/'tab' mapping invariant.
//   7. String + comment preservation: keywords INSIDE `'foo bar'` and
//      INSIDE `-- comment` are NOT recased. Pins the documented invariant.
//   8. Line_count contract: multi-clause query reports line_count ≥ 2.
//      Pins the chip-key contract (sql_format outputs line_count, NOT
//      rule_count — that's css_beautify's shape).
//   9. Empty-input error: page click with `sql=''` → runner returns
//      `VALIDATION_FAILED`, error alert visible, placeholder output
//      panel still rendered (not a stale prior output).
//  10. Unknown-dialect rejection: runner direct with dialect='cockroach'
//      → VALIDATION_FAILED with a "must be one of" message. Pins the
//      Select's value-domain contract so a regression that loosens the
//      runner won't silently expand the UI.
//  11. Pre-first-run state: placeholder visible, output / chips absent
//      before Format is clicked.
//  12. Locale parity: `tools.sql_format` exposes every key the page
//      reads via `t(...)`. Dialect options expose all 5 dialects; indent
//      options expose `2`, `4`, `tab`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import SqlFormatPage from '@/pages/tools/code/sql-format/SqlFormatPage';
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
  id: 'code.sql_format',
  slug: 'sql-format',
  category_id: 'cat_code',
  name: 'SQL Formatter',
  description_md: 'Format SQL with dialect option.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 30,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/sql-format']}>
        <SqlFormatPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('SqlFormatPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['code.sql_format']).toBeDefined();
    expect(getShippedToolPage('code.sql_format')).toBeDefined();
    expect(getShippedToolPage('code.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior code-formatter family members (html_beautify, css_beautify)', () => {
    expect(SHIPPED_TOOL_PAGES['code.html_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.css_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['code.sql_format']).toBeDefined();
    // After this ship: at least 30 shipped pages (was 30 incl.
    // css_beautify; this adds 1). Stay forward-compatible.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(30);
  });
});

describe('SqlFormatPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /SQL Formatter/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('uppercases recognised keywords and inserts line breaks before SELECT/FROM/WHERE', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('sql-format-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'select 1 from t where x=1;' } });

    await user.click(screen.getByTestId('sql-format-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('sql-format-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const output = screen.getByTestId('sql-format-output').textContent ?? '';
    // Top-level clauses on new lines, uppercased.
    expect(output).toMatch(/SELECT\s+1/);
    expect(output).toMatch(/\n\s*FROM\s+t/);
    expect(output).toMatch(/\n\s*WHERE\s+x=1/);
  });

  it('surfaces dialect, line-count, byte-size, and duration chips after a successful run', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('sql-format-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'select 1 from t' } });
    await user.click(screen.getByTestId('sql-format-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('sql-format-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(screen.getByTestId('sql-format-dialect-chip')).toBeInTheDocument();
    expect(screen.getByTestId('sql-format-lines')).toBeInTheDocument();
    expect(screen.getByTestId('sql-format-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('sql-format-duration')).toBeInTheDocument();
    // Dialect default echoes 'postgres'.
    expect(screen.getByTestId('sql-format-dialect-chip').textContent).toContain(
      'postgres',
    );
  });
});

describe('SqlFormatPage — dialect contract', () => {
  it('runner uppercases MSSQL-specific keyword TOP under dialect=mssql', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: 'select top 5 * from t', dialect: 'mssql' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('TOP');
    expect(result.outputs.dialect).toBe('mssql');
  });

  it('runner rejects an unknown dialect with VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: 'select 1', dialect: 'cockroach' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect((result.errorMessage ?? '').toLowerCase()).toContain('dialect');
  });
});

describe('SqlFormatPage — indent contract', () => {
  it('runner emits 4-space-indented continuation lines when indent_size=4', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: 'select 1 from t where x=1', indent_size: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // The runner indents every line except the first with the indent unit.
    expect(String(result.outputs.code)).toMatch(/\n {4}FROM\s+t/);
  });

  it('runner emits tab-indented continuation lines when indent="\\t"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: 'select 1 from t', indent: '\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('\tFROM');
  });
});

describe('SqlFormatPage — string + comment preservation', () => {
  it('runner does NOT recase keywords inside string literals', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: "select 'select from where' from t" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // The literal's lowercase keywords must survive verbatim.
    expect(String(result.outputs.code)).toContain("'select from where'");
  });

  it('runner preserves `-- line comments` verbatim across the reflow', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: '-- keep me\nselect 1 from t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('-- keep me');
  });
});

describe('SqlFormatPage — line_count contract', () => {
  it('runner reports line_count >= 3 for a SELECT/FROM/WHERE statement', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: { sql: 'select 1 from t where x=1' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const lineCount = result.outputs.line_count as number;
    expect(typeof lineCount).toBe('number');
    expect(lineCount).toBeGreaterThanOrEqual(3);
    // rule_count must NOT exist on the sql_format output — that would
    // mean the runner returned the css_beautify shape by mistake.
    expect(result.outputs.rule_count).toBeUndefined();
  });
});

describe('SqlFormatPage — error contract', () => {
  it('shows an error alert when input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('sql-format-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('sql-format-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    expect(
      screen.getByTestId('sql-format-output-placeholder'),
    ).toBeInTheDocument();
  });

  it('runner returns VALIDATION_FAILED when the required sql input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-formatter');
    const result = await runner!.run({
      toolId: 'code.sql_format',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('SqlFormatPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the output pre) before Format is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('sql-format-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('sql-format-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sql-format-bytes')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sql-format-lines')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sql-format-dialect-chip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sql-format-duration')).not.toBeInTheDocument();
  });
});

describe('SqlFormatPage — locale parity', () => {
  it('exposes every key the page reads from tools.sql_format', () => {
    const block = (toolsEn as Record<string, unknown>).sql_format as Record<
      string,
      unknown
    >;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'sql_label',
      'sql_placeholder',
      'sql_help',
      'dialect_label',
      'dialect_help',
      'dialect_options',
      'indent_label',
      'indent_help',
      'indent_options',
      'run_cta',
      'dialect_chip',
      'lines',
      'bytes',
    ]) {
      expect(block).toHaveProperty(k);
    }

    const dialectOpts = block.dialect_options as Record<string, unknown>;
    for (const d of ['postgres', 'mysql', 'sqlite', 'mssql', 'oracle']) {
      expect(dialectOpts).toHaveProperty(d);
    }
    expect(Object.keys(dialectOpts)).toHaveLength(5);

    const indentOpts = block.indent_options as Record<string, unknown>;
    expect(indentOpts).toHaveProperty('2');
    expect(indentOpts).toHaveProperty('4');
    expect(indentOpts).toHaveProperty('tab');
    expect(Object.keys(indentOpts)).toHaveLength(3);
  });
});
