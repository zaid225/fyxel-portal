// Smoke tests for MarkdownTableGeneratorPage (TOOL-generators.markdown_table_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import MarkdownTableGeneratorPage from '@/pages/tools/generators/markdown-table-generator/MarkdownTableGeneratorPage';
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
  id: 'cat_generators',
  slug: 'generators',
  name: 'Generators',
  icon: 'Sparkles',
  description: 'Generators.',
  sort_order: 70,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'generators.markdown_table_generator',
  slug: 'markdown-table-generator',
  category_id: 'cat_generators',
  name: 'Markdown Table Generator',
  description_md: 'MD tables.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 73,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/generators/markdown-table-generator']}>
        <MarkdownTableGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('MarkdownTableGeneratorPage — registry', () => {
  it('is registered + fallback resolves', () => {
    expect(SHIPPED_TOOL_PAGES['generators.markdown_table_generator']).toBeDefined();
    expect(getShippedToolPage('generators.markdown_table_generator')).toBeDefined();
    expect(findShippedToolFallback('generators', 'markdown-table-generator')).not.toBeNull();
  });
});

describe('MarkdownTableGeneratorPage — render + happy path', () => {
  it('converts CSV to a pipe table with header separator', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('md-table-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('md-table-text')) as HTMLTextAreaElement,
      { target: { value: 'a,b,c\n1,2,3\n4,5,6' } },
    );
    await user.click(screen.getByTestId('md-table-run'));

    const out = await screen.findByTestId('md-table-output');
    expect(out.textContent).toContain('|');
    expect(out.textContent).toContain('---');
    expect(out.textContent).toContain('a');
    expect(out.textContent).toContain('1');
    expect(screen.getByTestId('md-table-rows').textContent).toContain('2');
    expect(screen.getByTestId('md-table-cols').textContent).toContain('3');
  });
});

describe('MarkdownTableGeneratorPage — runner contracts (direct)', () => {
  it('TSV input also works', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.markdown_table_generator',
      inputs: { tsv: 'name\trole\nAlice\tEngineer' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.table as string).toContain('| name');
    expect(result.outputs.table as string).toContain('| Alice');
  });

  it('empty input → VALIDATION_FAILED', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.markdown_table_generator',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('MarkdownTableGeneratorPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).markdown_table_generator as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'format_label',
      'text_label',
      'csv_placeholder',
      'tsv_placeholder',
      'text_help',
      'run_cta',
      'rows_chip',
      'cols_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const formatOpts = b.format_options as Record<string, unknown>;
    expect(typeof formatOpts.csv).toBe('string');
    expect(typeof formatOpts.tsv).toBe('string');
  });
});
