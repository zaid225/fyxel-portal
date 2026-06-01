// Smoke tests for CodeDiffPage (TOOL-code.code_diff).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CodeDiffPage from '@/pages/tools/code/code-diff/CodeDiffPage';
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
  id: 'code.code_diff',
  slug: 'code-diff',
  category_id: 'cat_code',
  name: 'Code Diff Viewer',
  description_md: 'Code diff.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 81,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/code-diff']}>
        <CodeDiffPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('CodeDiffPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.code_diff']).toBeDefined();
    expect(getShippedToolPage('code.code_diff')).toBeDefined();
    expect(findShippedToolFallback('code', 'code-diff')).not.toBeNull();
    expect(findShippedToolFallback('code', 'markdown-preview')).not.toBeNull();
  });
});

describe('CodeDiffPage — render + happy path', () => {
  it('shows added and removed rows + stats chips', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('code-diff-output-placeholder')).toBeInTheDocument();

    const leftTa = (await screen.findByTestId('code-diff-left')) as HTMLTextAreaElement;
    const rightTa = (await screen.findByTestId('code-diff-right')) as HTMLTextAreaElement;
    fireEvent.change(leftTa, { target: { value: 'a\nb\nc' } });
    fireEvent.change(rightTa, { target: { value: 'a\nB\nc' } });
    await user.click(screen.getByTestId('code-diff-run'));

    const out = await screen.findByTestId('code-diff-output');
    expect(out).toBeInTheDocument();
    // Should have at least one add row and one remove row (b/B differ).
    expect(out.querySelectorAll('[data-type="add"]').length).toBeGreaterThanOrEqual(1);
    expect(out.querySelectorAll('[data-type="remove"]').length).toBeGreaterThanOrEqual(1);
    // Stats chips show counts.
    expect(screen.getByTestId('code-diff-added').textContent).toContain('1');
    expect(screen.getByTestId('code-diff-removed').textContent).toContain('1');
  });
});

describe('CodeDiffPage — runner contracts (direct)', () => {
  it('identical inputs → 0 added + 0 removed', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.code_diff',
      inputs: { left: 'a\nb\nc', right: 'a\nb\nc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const stats = result.outputs.stats as { added: number; removed: number; unchanged: number };
    expect(stats.added).toBe(0);
    expect(stats.removed).toBe(0);
    expect(stats.unchanged).toBe(3);
  });

  it('ignore_whitespace=true collapses spacing-only differences', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.code_diff',
      inputs: { left: 'a   b', right: 'a b', ignore_whitespace: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const stats = result.outputs.stats as { added: number; removed: number };
    expect(stats.added).toBe(0);
    expect(stats.removed).toBe(0);
  });

  it('missing left → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.code_diff',
      inputs: { right: 'x' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('CodeDiffPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).code_diff as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'left_label',
      'left_placeholder',
      'right_label',
      'right_placeholder',
      'ignore_ws_label',
      'ignore_ws_help',
      'run_cta',
      'copy_unified_cta',
      'added_chip',
      'removed_chip',
      'unchanged_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
