import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import SvgPathSimplifyPage from '@/pages/tools/svg/svg-path-simplify/SvgPathSimplifyPage';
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
const TOOL: PublicTool = { id: 'svg.svg_path_simplify', slug: 'svg-path-simplify', category_id: 'cat_svg', name: 'SVG Path Simplify', description_md: '.', input_type: 'svg', output_type: 'svg', plan_gate: 'free', metadata: null, sort_order: 9, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/svg/svg-path-simplify']}>
        <SvgPathSimplifyPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('SvgPathSimplifyPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['svg.svg_path_simplify']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('svg', 'svg-path-simplify')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Path Simplify|Simplify/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: simplifies a linear path', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('svg-client-runner');
    const result = await runner!.run({
      toolId: 'svg.svg_path_simplify',
      inputs: { svg: '<svg><path d="M0 0 L1 0 L2 0 L3 0 L4 0"/></svg>', tolerance: 1 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.paths_processed).toBe(1);
    expect(result.outputs.original_points).toBeGreaterThan(0);
    expect(result.outputs.simplified_points).toBeLessThanOrEqual(result.outputs.original_points as number);
  });
});
