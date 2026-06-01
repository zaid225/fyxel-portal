// Smoke tests for SqlMinifyPage (TOOL-code.sql_minify).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import SqlMinifyPage from '@/pages/tools/code/sql-minify/SqlMinifyPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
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
  description: 'Code tools.',
  sort_order: 40,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'code.sql_minify',
  slug: 'sql-minify',
  category_id: 'cat_code',
  name: 'SQL Minifier',
  description_md: 'Minify SQL.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 13,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/sql-minify']}>
        <SqlMinifyPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('SqlMinifyPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.sql_minify']).toBeDefined();
    expect(getShippedToolPage('code.sql_minify')).toBeDefined();
    expect(findShippedToolFallback('code', 'sql-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'sql-format')).not.toBeNull();
  });
});

describe('SqlMinifyPage — render + happy path', () => {
  it('shows placeholder pre-run and minifies SQL on click', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /SQL Minifier/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('sql-minify-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('sql-minify-sql')) as HTMLTextAreaElement;
    fireEvent.change(ta, {
      target: { value: 'SELECT *\nFROM   users\nWHERE  id = 1;\n' },
    });
    await user.click(screen.getByTestId('sql-minify-run'));

    const out = await screen.findByTestId('sql-minify-output');
    // Multiple spaces collapsed to single, newlines flattened.
    expect(out.textContent).toContain('SELECT * FROM users WHERE id = 1');
    expect(screen.getByTestId('sql-minify-original-chip')).toBeInTheDocument();
    expect(screen.getByTestId('sql-minify-minified-chip')).toBeInTheDocument();
  });
});

describe('SqlMinifyPage — runner contracts (direct)', () => {
  it('default strips -- line comments and /* block */ comments', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.sql_minify',
      inputs: { sql: '-- header\nSELECT 1; /* trailer */' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).not.toContain('--');
    expect(result.outputs.code as string).not.toContain('/*');
    expect(result.outputs.code as string).toContain('SELECT 1');
  });

  it('protects string literals: internal whitespace in quoted text preserved', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.sql_minify',
      inputs: { sql: "SELECT 'a   b   c' FROM t;" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain("'a   b   c'");
  });

  it('missing sql → VALIDATION_FAILED', async () => {
    const { codeFormatterRunner } = await import('@/lib/runners/code-formatter');
    const result = await codeFormatterRunner.run({
      toolId: 'code.sql_minify',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('SqlMinifyPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).sql_minify as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'sql_label',
      'sql_placeholder',
      'sql_help',
      'keep_comments_label',
      'keep_comments_help',
      'run_cta',
      'code_aria',
      'download_cta',
      'original_chip',
      'minified_chip',
      'reduction_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
