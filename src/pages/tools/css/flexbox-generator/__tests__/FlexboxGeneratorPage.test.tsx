import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import FlexboxGeneratorPage from '@/pages/tools/css/flexbox-generator/FlexboxGeneratorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = { id: 'cat_css', slug: 'css', name: 'CSS', icon: 'Square', description: '.', sort_order: 60, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'css.flexbox_generator', slug: 'flexbox-generator', category_id: 'cat_css', name: 'Flexbox Generator', description_md: '.', input_type: 'css', output_type: 'css', plan_gate: 'free', metadata: null, sort_order: 58, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/flexbox-generator']}>
        <FlexboxGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('FlexboxGeneratorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['css.flexbox_generator']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('css', 'flexbox-generator')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Flexbox/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: default flex returns display:flex CSS', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.flexbox_generator', inputs: { direction: 'row', wrap: 'nowrap', justify_content: 'flex-start', align_items: 'stretch', align_content: 'normal', gap: 8 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.css).toContain('display: flex');
  });
  it('runner-direct: invalid direction → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.flexbox_generator', inputs: { direction: 'diagonal' } });
    expect(result.ok).toBe(false);
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).flexbox_generator as Record<string, unknown>;
    for (const k of ['title', 'direction_label', 'wrap_label', 'justify_label', 'align_label', 'gap_label']) expect(block).toHaveProperty(k);
  });
});
