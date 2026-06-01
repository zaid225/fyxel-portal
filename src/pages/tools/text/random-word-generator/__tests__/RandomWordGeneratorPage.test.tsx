// Smoke tests for the Random Word Generator page (TOOL-text.random_word_generator).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RandomWordGeneratorPage from '@/pages/tools/text/random-word-generator/RandomWordGeneratorPage';
import { SHIPPED_TOOL_PAGES, SHIPPED_TOOL_COUNT, getShippedToolPage } from '@/pages/tools/_shipped';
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
  id: 'cat_text', slug: 'text', name: 'Text Tools', icon: 'Type',
  description: 'Text manipulation utilities.', sort_order: 10,
  is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'text.random_word_generator', slug: 'random-word-generator', category_id: 'cat_text',
  name: 'Random Word Generator', description_md: 'Pick random words.',
  input_type: 'none', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 12, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/random-word-generator']}>
        <RandomWordGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined }, configurable: true,
    });
  }
});

describe('RandomWordGeneratorPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.random_word_generator']).toBeDefined();
    expect(getShippedToolPage('text.random_word_generator')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(56);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'random-word-generator')).not.toBeNull();
  });
});

describe('RandomWordGeneratorPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Random Word Generator/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('random-word-generator-output-placeholder')).toBeInTheDocument();
  });
});

describe('RandomWordGeneratorPage — happy path', () => {
  it('produces 5 words by default', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByTestId('random-word-generator-run'));
    const out = await screen.findByTestId('random-word-generator-output');
    const text = out.textContent ?? '';
    // 5 words → 4 spaces between them, no trailing space.
    const wordCount = text.trim().split(/\s+/).length;
    expect(wordCount).toBe(5);
  });
});

describe('RandomWordGeneratorPage — runner contracts', () => {
  it('default count=5 returns 5 words', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.random_word_generator',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const words = result.outputs.words as string[];
    expect(words).toHaveLength(5);
  });

  it('count clamps below MIN=1', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.random_word_generator',
      inputs: { count: -10 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.words as string[]).length).toBe(1);
  });

  it('count clamps above MAX=500', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.random_word_generator',
      inputs: { count: 99999 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.words as string[]).length).toBe(500);
  });

  it('honours custom in-range count', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.random_word_generator',
      inputs: { count: 7 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.words as string[]).length).toBe(7);
  });
});

describe('RandomWordGeneratorPage — locale parity', () => {
  it('exposes leaf keys + ICU plural chip', () => {
    const block = (toolsEn as Record<string, unknown>).random_word_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'count_label', 'count_help', 'words_chip', ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
