// Smoke tests for the Bionic Reading page (text.bionic_reading).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import BionicReadingPage from '@/pages/tools/text/bionic-reading/BionicReadingPage';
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
  id: 'text.bionic_reading', slug: 'bionic-reading', category_id: 'cat_text',
  name: 'Bionic Reading', description_md: 'Bold first 40% of words.',
  input_type: 'text', output_type: 'html', plan_gate: 'free',
  metadata: null, sort_order: 19, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/bionic-reading']}>
        <BionicReadingPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('BionicReadingPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.bionic_reading']).toBeDefined();
    expect(getShippedToolPage('text.bionic_reading')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'bionic-reading')).not.toBeNull();
  });
});

describe('BionicReadingPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Bionic Reading/i, level: 1 })).toBeInTheDocument();
  });
});

describe('BionicReadingPage — happy path', () => {
  it('renders bold markup for "Hello world"', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('bionic-reading-text'), 'Hello world');
    await user.click(screen.getByTestId('bionic-reading-run'));
    const preview = await screen.findByTestId('bionic-reading-preview');
    // The preview should contain a <b> tag (from the sanitized HTML).
    expect(preview.querySelectorAll('b').length).toBeGreaterThan(0);
    // Plain text content should still contain both words.
    expect(preview).toHaveTextContent(/Hello\s+world/);
  });
});

describe('BionicReadingPage — runner contracts', () => {
  it('bolds the first ~40% of each word', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.bionic_reading',
      inputs: { text: 'Hello' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Hello length=5; ceil(5 * 0.4) = 2 → <b>He</b>llo
    expect(result.outputs.html).toBe('<b>He</b>llo');
  });

  it('escapes HTML metacharacters in user text before wrapping', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.bionic_reading',
      inputs: { text: 'A & B' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const html = result.outputs.html as string;
    expect(html).toContain('&amp;');
    expect(html).not.toContain(' & ');
  });

  it('preserves whitespace and punctuation between words', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.bionic_reading',
      inputs: { text: 'one  two\nthree' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const html = result.outputs.html as string;
    expect(html).toContain('  '); // double space preserved
    expect(html).toContain('\n');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.bionic_reading', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('BionicReadingPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).bionic_reading as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'help', 'preview_heading', 'markup_heading', 'copy_html']) {
      expect(block).toHaveProperty(k);
    }
  });
});
