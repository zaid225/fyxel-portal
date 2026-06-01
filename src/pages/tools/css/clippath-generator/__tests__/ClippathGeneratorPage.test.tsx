import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import ClippathGeneratorPage from '@/pages/tools/css/clippath-generator/ClippathGeneratorPage';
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
const TOOL: PublicTool = { id: 'css.clippath_generator', slug: 'clippath-generator', category_id: 'cat_css', name: 'Clippath Generator', description_md: '.', input_type: 'css', output_type: 'css', plan_gate: 'free', metadata: null, sort_order: 60, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/clippath-generator']}>
        <ClippathGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('ClippathGeneratorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['css.clippath_generator']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('css', 'clippath-generator')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    // The shell uses tool.name from the fixture ('Clippath Generator').
    expect(await screen.findByRole('heading', { name: /Clippath/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: hexagon preset returns polygon CSS', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.clippath_generator', inputs: { preset: 'hexagon' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.css).toContain('clip-path');
    expect(result.outputs.value).toMatch(/^polygon\(/);
    expect(result.outputs.preset).toBe('hexagon');
  });
  it('runner-direct: unknown preset → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    const result = await runner!.run({ toolId: 'css.clippath_generator', inputs: { preset: 'dodecagon' } });
    expect(result.ok).toBe(false);
  });
  it('exposes 10 preset options', () => {
    const block = (toolsEn as Record<string, unknown>).clippath_generator as Record<string, unknown>;
    const opts = block.preset_options as Record<string, string>;
    for (const p of ['triangle', 'trapezoid', 'parallelogram', 'rhombus', 'pentagon', 'hexagon', 'star', 'arrow', 'speech_bubble', 'zigzag']) expect(opts).toHaveProperty(p);
  });
});
