// Smoke tests for the Number to Words page (text.number_to_words_english).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import NumberToWordsEnglishPage from '@/pages/tools/text/number-to-words-english/NumberToWordsEnglishPage';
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
  id: 'text.number_to_words_english', slug: 'number-to-words-english', category_id: 'cat_text',
  name: 'Number to Words (English)', description_md: 'Integer → English.',
  input_type: 'number', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 21, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/number-to-words-english']}>
        <NumberToWordsEnglishPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('NumberToWordsEnglishPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.number_to_words_english']).toBeDefined();
    expect(getShippedToolPage('text.number_to_words_english')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'number-to-words-english')).not.toBeNull();
  });
});

describe('NumberToWordsEnglishPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Number to Words/i, level: 1 })).toBeInTheDocument();
  });
});

describe('NumberToWordsEnglishPage — happy path', () => {
  it('renders "one hundred twenty-three" for 123', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLInputElement>('number-to-words-english-number'), '123');
    await user.click(screen.getByTestId('number-to-words-english-run'));
    const out = await screen.findByTestId('number-to-words-english-output');
    expect(out).toHaveTextContent(/one hundred twenty-three/i);
  });
});

describe('NumberToWordsEnglishPage — runner contracts', () => {
  it('0 → "zero"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.number_to_words_english',
      inputs: { number: 0 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('zero');
  });

  it('1000000 → "one million"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.number_to_words_english',
      inputs: { number: 1_000_000 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('one million');
  });

  it('negative numbers prefixed with "negative"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.number_to_words_english',
      inputs: { number: -7 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('negative seven');
  });

  it('decimals → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.number_to_words_english',
      inputs: { number: 1.5 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('out-of-range → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.number_to_words_english',
      inputs: { number: 1e16 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('NumberToWordsEnglishPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).number_to_words_english as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'number_label', 'number_placeholder', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
