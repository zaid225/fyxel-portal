// Smoke tests for the Comma Separator page (TOOL-text.comma_separator).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CommaSeparatorPage from '@/pages/tools/text/comma-separator/CommaSeparatorPage';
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
  id: 'text.comma_separator', slug: 'comma-separator', category_id: 'cat_text',
  name: 'Comma Separator', description_md: 'Lines → CSV.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 13, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/comma-separator']}>
        <CommaSeparatorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('CommaSeparatorPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.comma_separator']).toBeDefined();
    expect(getShippedToolPage('text.comma_separator')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(56);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'comma-separator')).not.toBeNull();
  });
});

describe('CommaSeparatorPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Comma Separator/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('comma-separator-output-placeholder')).toBeInTheDocument();
  });
});

describe('CommaSeparatorPage — happy path', () => {
  it('joins 3 lines with default ", "', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('comma-separator-text'), 'a{Enter}b{Enter}c');
    await user.click(screen.getByTestId('comma-separator-run'));
    const out = await screen.findByTestId('comma-separator-output');
    expect(out).toHaveTextContent('a, b, c');
  });
});

describe('CommaSeparatorPage — runner contracts', () => {
  it('defaults to ", " and reports count', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.comma_separator',
      inputs: { text: 'a\nb\nc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a, b, c');
    expect(result.outputs.count).toBe(3);
  });

  it('trims items and drops blanks', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.comma_separator',
      inputs: { text: '  one  \n\n  two  \n  ' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('one, two');
    expect(result.outputs.count).toBe(2);
  });

  it('honours custom separator', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.comma_separator',
      inputs: { text: 'x\ny\nz', separator: ' | ' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('x | y | z');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.comma_separator', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('CommaSeparatorPage — locale parity', () => {
  it('exposes leaf keys + ICU plural chip', () => {
    const block = (toolsEn as Record<string, unknown>).comma_separator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'separator_label', 'items_chip', ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
