// Smoke tests for the Punctuation Remover page (text.punctuation_remover).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import PunctuationRemoverPage from '@/pages/tools/text/punctuation-remover/PunctuationRemoverPage';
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
  id: 'text.punctuation_remover', slug: 'punctuation-remover', category_id: 'cat_text',
  name: 'Punctuation Remover', description_md: 'Strip punctuation.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 18, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/punctuation-remover']}>
        <PunctuationRemoverPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('PunctuationRemoverPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.punctuation_remover']).toBeDefined();
    expect(getShippedToolPage('text.punctuation_remover')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'punctuation-remover')).not.toBeNull();
  });
});

describe('PunctuationRemoverPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Punctuation Remover/i, level: 1 })).toBeInTheDocument();
  });
});

describe('PunctuationRemoverPage — happy path', () => {
  it('strips common punctuation', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('punctuation-remover-text'), 'Hello, world!');
    await user.click(screen.getByTestId('punctuation-remover-run'));
    const out = await screen.findByTestId('punctuation-remover-output');
    expect(out).toHaveTextContent('Hello world');
  });
});

describe('PunctuationRemoverPage — runner contracts', () => {
  it('strips ASCII punctuation', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.punctuation_remover',
      inputs: { text: 'Hello, "world"! How are you?' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('Hello world How are you');
  });

  it('strips Unicode punctuation (Spanish ¿¡, CJK 「」)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.punctuation_remover',
      inputs: { text: '¿Hola? ¡Sí! 「いらっしゃい」' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const out = result.outputs.text as string;
    expect(out).not.toMatch(/[¿¡?!「」]/);
    expect(out).toContain('Hola');
    expect(out).toContain('Sí');
  });

  it('preserves digits, letters, and spaces', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.punctuation_remover',
      inputs: { text: 'abc 123 ABC' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('abc 123 ABC');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.punctuation_remover', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('PunctuationRemoverPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).punctuation_remover as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
