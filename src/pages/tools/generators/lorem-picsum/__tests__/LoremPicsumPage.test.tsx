// Smoke tests for LoremPicsumPage (TOOL-generators.lorem_picsum).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import LoremPicsumPage from '@/pages/tools/generators/lorem-picsum/LoremPicsumPage';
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
  id: 'cat_generators',
  slug: 'generators',
  name: 'Generators',
  icon: 'Sparkles',
  description: 'Generators.',
  sort_order: 70,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'generators.lorem_picsum',
  slug: 'lorem-picsum',
  category_id: 'cat_generators',
  name: 'Lorem Picsum',
  description_md: 'Picsum URLs.',
  input_type: 'form',
  output_type: 'image',
  plan_gate: 'free',
  metadata: null,
  sort_order: 72,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/generators/lorem-picsum']}>
        <LoremPicsumPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('LoremPicsumPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['generators.lorem_picsum']).toBeDefined();
    expect(getShippedToolPage('generators.lorem_picsum')).toBeDefined();
    expect(findShippedToolFallback('generators', 'lorem-picsum')).not.toBeNull();
    expect(findShippedToolFallback('generators', 'list-randomizer')).not.toBeNull();
  });
});

describe('LoremPicsumPage — render + happy path', () => {
  it('builds a URL with the default 800×450 + renders preview img', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('picsum-output-placeholder')).toBeInTheDocument();

    await user.click(screen.getByTestId('picsum-run'));

    const img = (await screen.findByTestId('picsum-preview')) as HTMLImageElement;
    expect(img.src).toContain('picsum.photos');
    expect(img.src).toContain('/800/450');
    expect(screen.getByTestId('picsum-row-url')).toBeInTheDocument();
    expect(screen.getByTestId('picsum-row-markdown')).toBeInTheDocument();
    expect(screen.getByTestId('picsum-row-html')).toBeInTheDocument();
  });

  it('seed appears in the URL when provided', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(
      (await screen.findByTestId('picsum-seed')) as HTMLInputElement,
      { target: { value: 'my-fixture' } },
    );
    await user.click(screen.getByTestId('picsum-run'));

    const img = (await screen.findByTestId('picsum-preview')) as HTMLImageElement;
    expect(img.src).toContain('/seed/my-fixture/');
  });
});

describe('LoremPicsumPage — runner contracts (direct)', () => {
  it('default request builds a 200×200 URL', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.lorem_picsum',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.url).toBe('https://picsum.photos/200/200');
    expect(result.outputs.width).toBe(200);
    expect(result.outputs.height).toBe(200);
  });

  it('grayscale + blur produce ?grayscale&blur=N', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.lorem_picsum',
      inputs: { width: 400, height: 300, grayscale: true, blur: 5 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.url as string).toContain('grayscale');
    expect(result.outputs.url as string).toContain('blur=5');
  });

  it('width clamped to [1, 5000]', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.lorem_picsum',
      inputs: { width: 99999, height: 200 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.width).toBe(5000);
  });
});

describe('LoremPicsumPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).lorem_picsum as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'width_label',
      'height_label',
      'seed_label',
      'blur_label',
      'grayscale_label',
      'help',
      'run_cta',
      'preview_aria',
      'url_label',
      'markdown_label',
      'html_label',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
