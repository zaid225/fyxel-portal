import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import CubicBezierPage from '@/pages/tools/css/cubic-bezier/CubicBezierPage';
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
const TOOL: PublicTool = { id: 'css.cubic_bezier', slug: 'cubic-bezier', category_id: 'cat_css', name: 'Cubic Bezier', description_md: '.', input_type: 'css', output_type: 'css', plan_gate: 'free', metadata: null, sort_order: 61, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/cubic-bezier']}>
        <CubicBezierPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CubicBezierPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['css.cubic_bezier']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('css', 'cubic-bezier')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    // The shell uses tool.name from the fixture ('Cubic Bezier').
    expect(await screen.findByRole('heading', { name: /Cubic Bezier/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: ease-in-out preset returns CSS + samples', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.cubic_bezier', inputs: { preset: 'ease-in-out' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.css).toContain('transition-timing-function');
    expect(result.outputs.value).toContain('cubic-bezier');
    expect(Array.isArray(result.outputs.samples)).toBe(true);
  });
  it('runner-direct: custom control points', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.cubic_bezier', inputs: { p1x: 0.25, p1y: 0.1, p2x: 0.25, p2y: 1 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.p1x).toBeCloseTo(0.25);
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).cubic_bezier as Record<string, unknown>;
    for (const k of ['title', 'preset_label', 'preset_custom', 'preset_help']) expect(block).toHaveProperty(k);
  });
});
