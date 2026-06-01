// Smoke tests for the Add Line Numbers page (TOOL-text.add_line_numbers).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AddLineNumbersPage from '@/pages/tools/text/add-line-numbers/AddLineNumbersPage';
import {
  SHIPPED_TOOL_PAGES,
  SHIPPED_TOOL_COUNT,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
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
  id: 'text.add_line_numbers', slug: 'add-line-numbers', category_id: 'cat_text',
  name: 'Add Line Numbers', description_md: 'Prepend numbers to lines.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 8, is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/add-line-numbers']}>
        <AddLineNumbersPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('AddLineNumbersPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.add_line_numbers']).toBeDefined();
    expect(getShippedToolPage('text.add_line_numbers')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(48);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'add-line-numbers')).not.toBeNull();
  });
});

describe('AddLineNumbersPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Add Line Numbers/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('add-line-numbers-output-placeholder')).toBeInTheDocument();
  });
});

describe('AddLineNumbersPage — happy path', () => {
  it('prepends "1. ", "2. ", "3. " to 3 lines with defaults', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('add-line-numbers-text');
    await user.type(ta, 'apple{Enter}banana{Enter}cherry');
    await user.click(screen.getByTestId('add-line-numbers-run'));
    const out = await screen.findByTestId('add-line-numbers-output');
    expect(out).toHaveTextContent(/1\.\s*apple/);
    expect(out).toHaveTextContent(/2\.\s*banana/);
    expect(out).toHaveTextContent(/3\.\s*cherry/);
  });
});

describe('AddLineNumbersPage — runner contracts', () => {
  it('defaults to start=1, separator=". "', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.add_line_numbers',
      inputs: { text: 'one\ntwo' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('1. one\n2. two');
  });

  it('right-aligns numbers to a fixed-width gutter (1..10 → 2-char width)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const lines = Array.from({ length: 10 }, (_, i) => `L${i + 1}`).join('\n');
    const result = await runner!.run({
      toolId: 'text.add_line_numbers',
      inputs: { text: lines },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Line 1 should be padded to 2-char width with a leading space.
    const outLines = (result.outputs.text as string).split('\n');
    expect(outLines[0]).toBe(' 1. L1');
    expect(outLines[9]).toBe('10. L10');
  });

  it('honours custom start and separator', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.add_line_numbers',
      inputs: { text: 'x\ny', start: 100, separator: ': ' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('100: x\n101: y');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.add_line_numbers', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('AddLineNumbersPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).add_line_numbers as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'start_label', 'start_help', 'separator_label', 'separator_placeholder', 'separator_help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
