// Smoke tests for the Prefix/Suffix Lines page (TOOL-text.prefix_suffix_lines).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import PrefixSuffixLinesPage from '@/pages/tools/text/prefix-suffix-lines/PrefixSuffixLinesPage';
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
  id: 'text.prefix_suffix_lines', slug: 'prefix-suffix-lines', category_id: 'cat_text',
  name: 'Prefix / Suffix Lines', description_md: 'Wrap each line.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 9, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/prefix-suffix-lines']}>
        <PrefixSuffixLinesPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('PrefixSuffixLinesPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.prefix_suffix_lines']).toBeDefined();
    expect(getShippedToolPage('text.prefix_suffix_lines')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(56);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'prefix-suffix-lines')).not.toBeNull();
  });
});

describe('PrefixSuffixLinesPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Prefix.*Suffix Lines/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('prefix-suffix-lines-output-placeholder')).toBeInTheDocument();
  });
});

describe('PrefixSuffixLinesPage — happy path', () => {
  it('wraps each line with prefix and suffix', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('prefix-suffix-lines-text'), 'a{Enter}b');
    await user.type(screen.getByTestId<HTMLInputElement>('prefix-suffix-lines-prefix'), '// ');
    await user.type(screen.getByTestId<HTMLInputElement>('prefix-suffix-lines-suffix'), ';');
    await user.click(screen.getByTestId('prefix-suffix-lines-run'));
    const out = await screen.findByTestId('prefix-suffix-lines-output');
    expect(out).toHaveTextContent('// a;');
    expect(out).toHaveTextContent('// b;');
  });
});

describe('PrefixSuffixLinesPage — runner contracts', () => {
  it('defaults: empty prefix + empty suffix → input unchanged', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.prefix_suffix_lines',
      inputs: { text: 'one\ntwo' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('one\ntwo');
  });

  it('honours prefix and suffix together', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.prefix_suffix_lines',
      inputs: { text: 'A\nB', prefix: '[', suffix: ']' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('[A]\n[B]');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.prefix_suffix_lines', inputs: { prefix: 'x' } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('PrefixSuffixLinesPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).prefix_suffix_lines as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'prefix_label', 'prefix_help', 'suffix_label', 'suffix_help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
