// Smoke tests for ListRandomizerPage (TOOL-generators.list_randomizer).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ListRandomizerPage from '@/pages/tools/generators/list-randomizer/ListRandomizerPage';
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
  id: 'generators.list_randomizer',
  slug: 'list-randomizer',
  category_id: 'cat_generators',
  name: 'List Randomizer',
  description_md: 'Shuffle items.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 71,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/generators/list-randomizer']}>
        <ListRandomizerPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('ListRandomizerPage — registry', () => {
  it('is registered + fallback resolves + prior generators fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['generators.list_randomizer']).toBeDefined();
    expect(getShippedToolPage('generators.list_randomizer')).toBeDefined();
    expect(findShippedToolFallback('generators', 'list-randomizer')).not.toBeNull();
    expect(findShippedToolFallback('generators', 'qr-code-generator')).not.toBeNull();
  });
});

describe('ListRandomizerPage — render + happy path', () => {
  it('shuffles a 4-item list deterministically with a seed', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('list-randomizer-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('list-randomizer-items')) as HTMLTextAreaElement,
      { target: { value: 'alpha\nbeta\ngamma\ndelta' } },
    );
    fireEvent.change(
      (await screen.findByTestId('list-randomizer-seed')) as HTMLInputElement,
      { target: { value: 'test-seed' } },
    );
    await user.click(screen.getByTestId('list-randomizer-run'));

    const out = await screen.findByTestId('list-randomizer-output');
    // Output should contain all 4 items but in some order.
    expect(out.textContent).toContain('alpha');
    expect(out.textContent).toContain('beta');
    expect(out.textContent).toContain('gamma');
    expect(out.textContent).toContain('delta');
    expect(screen.getByTestId('list-randomizer-count').textContent).toContain('4');
    expect(screen.getByTestId('list-randomizer-seeded')).toBeInTheDocument();
  });
});

describe('ListRandomizerPage — runner contracts (direct)', () => {
  it('seeded shuffle is deterministic across runs', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const r1 = await generatorsRunner.run({
      toolId: 'generators.list_randomizer',
      inputs: { items: 'a\nb\nc\nd\ne', seed: 'fixed' },
    });
    const r2 = await generatorsRunner.run({
      toolId: 'generators.list_randomizer',
      inputs: { items: 'a\nb\nc\nd\ne', seed: 'fixed' },
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) throw new Error('expected ok');
    expect(r1.outputs.text).toBe(r2.outputs.text);
    expect(r1.outputs.seeded).toBe(true);
  });

  it('empty items → VALIDATION_FAILED', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.list_randomizer',
      inputs: { items: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('ListRandomizerPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).list_randomizer as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'items_label',
      'items_placeholder',
      'items_help',
      'seed_label',
      'seed_placeholder',
      'seed_help',
      'keep_empty_label',
      'keep_empty_help',
      'run_cta',
      'count_chip',
      'unchanged_chip',
      'seeded_badge',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
