import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CssToTailwindPage from '@/pages/tools/code/css-to-tailwind/CssToTailwindPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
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

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_code', slug: 'code', name: 'Code & Dev Tools', icon: 'Code',
  description: 'Dev tools.', sort_order: 30, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'code.css_to_tailwind', slug: 'css-to-tailwind', category_id: 'cat_code',
  name: 'CSS to Tailwind', description_md: 'CSS → Tailwind.',
  input_type: 'css', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 23, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/css-to-tailwind']}>
        <CssToTailwindPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CssToTailwindPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['code.css_to_tailwind']).toBeDefined();
    expect(getShippedToolPage('code.css_to_tailwind')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('code', 'css-to-tailwind')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /CSS to Tailwind/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: returns classes + unmapped fields', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.css_to_tailwind',
      inputs: { css: '.x { padding: 8px; }' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.classes).toBe('string');
    expect(Array.isArray(result.outputs.unmapped)).toBe(true);
  });
  it('missing css → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'code.css_to_tailwind', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).css_to_tailwind as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'css_label', 'classes_heading', 'unmapped_heading']) {
      expect(block).toHaveProperty(k);
    }
  });
});
