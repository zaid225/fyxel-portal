// Smoke tests for the Sort Lines page (TOOL-text.sort_lines).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import SortLinesPage from '@/pages/tools/text/sort-lines/SortLinesPage';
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
  id: 'text.sort_lines', slug: 'sort-lines', category_id: 'cat_text',
  name: 'Sort Lines', description_md: 'Sort lines alphabetically.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 7, is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/sort-lines']}>
        <SortLinesPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('SortLinesPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.sort_lines']).toBeDefined();
    expect(getShippedToolPage('text.sort_lines')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(48);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'sort-lines')).not.toBeNull();
  });
});

describe('SortLinesPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Sort Lines/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('sort-lines-output-placeholder')).toBeInTheDocument();
  });
});

describe('SortLinesPage — happy path', () => {
  it('sorts ascending with default settings', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('sort-lines-text');
    await user.type(ta, 'cherry{Enter}apple{Enter}banana');
    await user.click(screen.getByTestId('sort-lines-run'));
    const out = await screen.findByTestId('sort-lines-output');
    expect(out).toHaveTextContent(/apple\s+banana\s+cherry/);
  });
});

describe('SortLinesPage — runner contracts', () => {
  it('default mode=asc sorts alphabetically (case-insensitive)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.sort_lines',
      inputs: { text: 'Charlie\nalpha\nBravo' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // sensitivity=base folds case, so order should be alpha < Bravo < Charlie.
    expect(result.outputs.text).toBe('alpha\nBravo\nCharlie');
  });

  it('mode=desc reverses after sort', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.sort_lines',
      inputs: { text: 'b\nc\na', mode: 'desc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('c\nb\na');
  });

  it('numeric=true enables natural ordering (file2 < file10)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.sort_lines',
      inputs: { text: 'file10\nfile2\nfile1', numeric: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('file1\nfile2\nfile10');
  });

  it('numeric=false (default) ranks file10 before file2', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.sort_lines',
      inputs: { text: 'file10\nfile2\nfile1' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('file1\nfile10\nfile2');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.sort_lines', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('SortLinesPage — locale parity', () => {
  it('exposes leaf keys + 2 mode options', () => {
    const block = (toolsEn as Record<string, unknown>).sort_lines as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'mode_label', 'mode_options', 'numeric_label', 'numeric_help']) {
      expect(block).toHaveProperty(k);
    }
    const modes = block.mode_options as Record<string, string>;
    for (const m of ['asc', 'desc']) {
      expect(modes).toHaveProperty(m);
    }
  });
});
