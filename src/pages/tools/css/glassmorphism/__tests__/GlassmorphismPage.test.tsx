import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import GlassmorphismPage from '@/pages/tools/css/glassmorphism/GlassmorphismPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = {
  id: 'cat_css', slug: 'css', name: 'CSS', icon: 'Square',
  description: '.', sort_order: 60, is_active: true, metadata: null, tools: [],
};
const TOOL: PublicTool = {
  id: 'css.glassmorphism', slug: 'glassmorphism', category_id: 'cat_css',
  name: 'Glassmorphism', description_md: '.',
  input_type: 'css', output_type: 'css', plan_gate: 'free',
  metadata: null, sort_order: 52, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/glassmorphism']}>
        <GlassmorphismPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('GlassmorphismPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['css.glassmorphism']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('css', 'glassmorphism')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Glassmorphism/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: default options return backdrop-filter CSS', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.glassmorphism', inputs: {} });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.css).toContain('backdrop-filter');
    expect(result.outputs.backdrop_filter).toContain('blur');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).glassmorphism as Record<string, unknown>;
    for (const k of ['title', 'blur_label', 'opacity_label', 'tint_label', 'border_label', 'shadow_label']) expect(block).toHaveProperty(k);
  });
});
