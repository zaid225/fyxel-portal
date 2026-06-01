// Smoke tests for JsonTreeViewPage (TOOL-json_data.json_tree_view).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonTreeViewPage from '@/pages/tools/json-data/json-tree-view/JsonTreeViewPage';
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
  id: 'json_data.json_tree_view',
  slug: 'json-tree-view',
  category_id: 'cat_json_data',
  name: 'JSON Tree Viewer',
  description_md: 'Tree view JSON.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 51,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-tree-view']}>
        <JsonTreeViewPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonTreeViewPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_tree_view']).toBeDefined();
    expect(getShippedToolPage('json_data.json_tree_view')).toBeDefined();
    expect(findShippedToolFallback('json-data', 'json-tree-view')).not.toBeNull();
    expect(findShippedToolFallback('json-data', 'json-diff')).not.toBeNull();
  });
});

describe('JsonTreeViewPage — render + happy path', () => {
  it('builds a tree for a nested object', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('json-tree-view-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('json-tree-view-json')) as HTMLTextAreaElement,
      { target: { value: '{"user":{"name":"Alice","age":30}}' } },
    );
    await user.click(screen.getByTestId('json-tree-view-run'));

    expect(await screen.findByTestId('json-tree-view-output')).toBeInTheDocument();
    // Root node has path `$`.
    expect(screen.getByTestId('json-tree-node-$')).toBeInTheDocument();
  });
});

describe('JsonTreeViewPage — runner contracts (direct)', () => {
  it('builds a tree with type-correct leaves', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_tree_view',
      inputs: { json: '{"a":1,"b":"x","c":true,"d":null,"e":[1,2]}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const tree = result.outputs.tree as { type: string; children: Array<{ key: string; type: string }> };
    expect(tree.type).toBe('object');
    expect(tree.children.length).toBe(5);
    expect(tree.children.find((c) => c.key === 'a')?.type).toBe('number');
    expect(tree.children.find((c) => c.key === 'b')?.type).toBe('string');
    expect(tree.children.find((c) => c.key === 'c')?.type).toBe('boolean');
    expect(tree.children.find((c) => c.key === 'd')?.type).toBe('null');
    expect(tree.children.find((c) => c.key === 'e')?.type).toBe('array');
  });

  it('invalid JSON → VALIDATION_FAILED', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_tree_view',
      inputs: { json: '{bad' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonTreeViewPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).json_tree_view as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'json_label',
      'json_placeholder',
      'run_cta',
      'expand_all',
      'collapse_all',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
