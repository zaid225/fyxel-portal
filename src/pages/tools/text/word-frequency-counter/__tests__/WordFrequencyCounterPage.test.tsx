// Smoke tests for the Word Frequency Counter page (text.word_frequency_counter).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import WordFrequencyCounterPage from '@/pages/tools/text/word-frequency-counter/WordFrequencyCounterPage';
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
  id: 'cat_text', slug: 'text', name: 'Text Tools', icon: 'Type',
  description: 'Text manipulation utilities.', sort_order: 10,
  is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'text.word_frequency_counter', slug: 'word-frequency-counter', category_id: 'cat_text',
  name: 'Word Frequency Counter', description_md: 'Count word occurrences.',
  input_type: 'text', output_type: 'table', plan_gate: 'free',
  metadata: null, sort_order: 20, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/word-frequency-counter']}>
        <WordFrequencyCounterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('WordFrequencyCounterPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.word_frequency_counter']).toBeDefined();
    expect(getShippedToolPage('text.word_frequency_counter')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'word-frequency-counter')).not.toBeNull();
  });
});

describe('WordFrequencyCounterPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Word Frequency Counter/i, level: 1 })).toBeInTheDocument();
  });
});

describe('WordFrequencyCounterPage — happy path', () => {
  it('renders the table after Run', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('word-frequency-counter-text'), 'the cat the dog the cat');
    await user.click(screen.getByTestId('word-frequency-counter-run'));
    const table = await screen.findByTestId('word-frequency-counter-table');
    expect(table).toBeInTheDocument();
    // total = 6, unique = 3
    const stats = screen.getByTestId('word-frequency-counter-stats');
    expect(stats).toHaveTextContent(/6/);
    expect(stats).toHaveTextContent(/3/);
  });
});

describe('WordFrequencyCounterPage — runner contracts', () => {
  it('default case-folded counts: "The the THE" → {the: 3}', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.word_frequency_counter',
      inputs: { text: 'The the THE' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.total_words).toBe(3);
    expect(result.outputs.unique_words).toBe(1);
    const freqs = result.outputs.frequencies as { word: string; count: number }[];
    expect(freqs[0]?.word).toBe('the');
    expect(freqs[0]?.count).toBe(3);
  });

  it('case_sensitive=true splits case variants', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.word_frequency_counter',
      inputs: { text: 'The the THE', case_sensitive: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.unique_words).toBe(3);
  });

  it('sorts by descending count then ascending word', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.word_frequency_counter',
      inputs: { text: 'a a a b b c' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const freqs = result.outputs.frequencies as { word: string; count: number }[];
    expect(freqs.map((f) => f.word)).toEqual(['a', 'b', 'c']);
    expect(freqs.map((f) => f.count)).toEqual([3, 2, 1]);
  });

  it('strips punctuation during tokenization', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.word_frequency_counter',
      inputs: { text: 'Hello, world! Hello.' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const freqs = result.outputs.frequencies as { word: string; count: number }[];
    const hello = freqs.find((f) => f.word === 'hello');
    expect(hello?.count).toBe(2);
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.word_frequency_counter', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('WordFrequencyCounterPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).word_frequency_counter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'case_sensitive_label', 'total_label', 'unique_label', 'col_word', 'col_count', 'copy_csv']) {
      expect(block).toHaveProperty(k);
    }
  });
});
