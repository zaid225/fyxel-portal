import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import SvgViewPage from '@/pages/tools/svg/svg-view/SvgViewPage';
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

const CAT: PublicCategory = { id: 'cat_svg', slug: 'svg', name: 'SVG', icon: 'Shapes', description: '.', sort_order: 60, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'svg.svg_view', slug: 'svg-view', category_id: 'cat_svg', name: 'SVG Viewer', description_md: '.', input_type: 'svg', output_type: 'svg', plan_gate: 'free', metadata: null, sort_order: 8, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/svg/svg-view']}>
        <SvgViewPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('SvgViewPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['svg.svg_view']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('svg', 'svg-view')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /SVG Viewer|Viewer/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: extracts viewBox + tag counts', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('svg-client-runner');
    const result = await runner!.run({
      toolId: 'svg.svg_view',
      inputs: { svg: '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M1 1z"/><circle cx="5" cy="5" r="2"/></svg>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.view_box).toBe('0 0 24 24');
    expect((result.outputs.tag_counts as Record<string, number>).path).toBe(1);
    expect((result.outputs.tag_counts as Record<string, number>).circle).toBe(1);
  });
});
