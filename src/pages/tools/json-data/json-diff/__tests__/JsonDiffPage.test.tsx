// Smoke tests for JsonDiffPage (TOOL-json_data.json_diff).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonDiffPage from '@/pages/tools/json-data/json-diff/JsonDiffPage';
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
  id: 'cat_json_data',
  slug: 'json-data',
  name: 'JSON & Data Tools',
  icon: 'FileJson',
  description: 'JSON tools.',
  sort_order: 20,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'json_data.json_diff',
  slug: 'json-diff',
  category_id: 'cat_json_data',
  name: 'JSON Diff',
  description_md: 'Diff two JSON values.',
  input_type: 'textarea',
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
      <MemoryRouter initialEntries={['/tools/json-data/json-diff']}>
        <JsonDiffPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonDiffPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_diff']).toBeDefined();
    expect(getShippedToolPage('json_data.json_diff')).toBeDefined();
    expect(findShippedToolFallback('json-data', 'json-diff')).not.toBeNull();
    expect(findShippedToolFallback('json-data', 'json-format')).not.toBeNull();
  });
});

describe('JsonDiffPage — render + happy path', () => {
  it('detects an addition + a replacement', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('json-diff-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('json-diff-a')) as HTMLTextAreaElement,
      { target: { value: '{"name":"Alice","age":30}' } },
    );
    fireEvent.change(
      (await screen.findByTestId('json-diff-b')) as HTMLTextAreaElement,
      { target: { value: '{"name":"Alice","age":31,"email":"a@b.com"}' } },
    );
    await user.click(screen.getByTestId('json-diff-run'));

    const out = await screen.findByTestId('json-diff-output');
    expect(out.querySelectorAll('[data-op="add"]').length).toBeGreaterThanOrEqual(1);
    expect(out.querySelectorAll('[data-op="replace"]').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('json-diff-additions').textContent).toContain('1');
    expect(screen.getByTestId('json-diff-changes').textContent).toContain('1');
  });
});

describe('JsonDiffPage — runner contracts (direct)', () => {
  it('identical inputs return empty diff + identical=true', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_diff',
      inputs: { json_a: '{"x":1}', json_b: '{"x":1}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect((result.outputs.diff as unknown[]).length).toBe(0);
    expect(result.outputs.identical).toBe(true);
  });

  it('invalid JSON_A → VALIDATION_FAILED', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_diff',
      inputs: { json_a: '{bad', json_b: '{}' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonDiffPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).json_diff as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'left_label',
      'left_placeholder',
      'right_label',
      'right_placeholder',
      'run_cta',
      'identical_badge',
      'additions',
      'deletions',
      'changes',
      'no_diff',
      'col_op',
      'col_path',
      'col_value',
      'copy_cta',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
