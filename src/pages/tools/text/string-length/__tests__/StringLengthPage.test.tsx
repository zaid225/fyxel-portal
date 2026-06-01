// Smoke tests for the String Length page (TOOL-text.string_length).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import StringLengthPage from '@/pages/tools/text/string-length/StringLengthPage';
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
  id: 'text.string_length', slug: 'string-length', category_id: 'cat_text',
  name: 'String Length', description_md: '4-way string metrics.',
  input_type: 'text', output_type: 'counts', plan_gate: 'free',
  metadata: null, sort_order: 14, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/string-length']}>
        <StringLengthPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('StringLengthPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.string_length']).toBeDefined();
    expect(getShippedToolPage('text.string_length')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(56);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'string-length')).not.toBeNull();
  });
});

describe('StringLengthPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /String Length/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the counts grid (4 cells)', async () => {
    renderPage();
    expect(await screen.findByTestId('string-length-count-characters')).toBeInTheDocument();
    expect(screen.getByTestId('string-length-count-characters_no_spaces')).toBeInTheDocument();
    expect(screen.getByTestId('string-length-count-bytes_utf8')).toBeInTheDocument();
    expect(screen.getByTestId('string-length-count-bytes_utf16')).toBeInTheDocument();
  });
});

// Page-level happy path (debounced auto-run after user types) is a flow-
// level concern best covered by Playwright. The runner-direct contracts
// below pin the count math; the render block above pins the grid layout.

describe('StringLengthPage — runner contracts', () => {
  it('counts characters / characters_no_spaces / bytes_utf8 / bytes_utf16', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.string_length',
      inputs: { text: 'ab c' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const counts = (result.outputs.counts as Record<string, number>);
    expect(counts.characters).toBe(4);
    expect(counts.characters_no_spaces).toBe(3);
    expect(counts.bytes_utf8).toBe(4);
    expect(counts.bytes_utf16).toBe(8); // text.length * 2
  });

  it('UTF-8 multi-byte: € is 3 bytes UTF-8, 2 bytes UTF-16', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.string_length',
      inputs: { text: '€' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const counts = (result.outputs.counts as Record<string, number>);
    expect(counts.characters).toBe(1);
    expect(counts.bytes_utf8).toBe(3);
    expect(counts.bytes_utf16).toBe(2);
  });

  it('empty string returns zeros across the board', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.string_length',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const counts = (result.outputs.counts as Record<string, number>);
    expect(counts.characters).toBe(0);
    expect(counts.bytes_utf8).toBe(0);
    expect(counts.bytes_utf16).toBe(0);
  });
});

describe('StringLengthPage — locale parity', () => {
  it('exposes 4 count keys', () => {
    const block = (toolsEn as Record<string, unknown>).string_length as Record<string, unknown>;
    expect(block).toBeDefined();
    const counts = block.counts as Record<string, string>;
    for (const k of ['characters', 'characters_no_spaces', 'bytes_utf8', 'bytes_utf16']) {
      expect(counts).toHaveProperty(k);
    }
  });
});
