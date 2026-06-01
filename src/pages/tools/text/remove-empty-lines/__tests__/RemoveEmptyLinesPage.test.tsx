// Smoke tests for the Remove Empty Lines page (TOOL-text.remove_empty_lines).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RemoveEmptyLinesPage from '@/pages/tools/text/remove-empty-lines/RemoveEmptyLinesPage';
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
  id: 'text.remove_empty_lines', slug: 'remove-empty-lines', category_id: 'cat_text',
  name: 'Remove Empty Lines', description_md: 'Filter blank lines.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 5, is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/remove-empty-lines']}>
        <RemoveEmptyLinesPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('RemoveEmptyLinesPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.remove_empty_lines']).toBeDefined();
    expect(getShippedToolPage('text.remove_empty_lines')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(48);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'remove-empty-lines')).not.toBeNull();
  });
});

describe('RemoveEmptyLinesPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Remove Empty Lines/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('remove-empty-lines-output-placeholder')).toBeInTheDocument();
  });
});

describe('RemoveEmptyLinesPage — happy path', () => {
  it('drops blank and whitespace-only lines', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('remove-empty-lines-text');
    await user.type(ta, 'a{Enter}{Enter}b{Enter}   {Enter}c');
    await user.click(screen.getByTestId('remove-empty-lines-run'));
    const out = await screen.findByTestId('remove-empty-lines-output');
    expect(out).toHaveTextContent(/a\s+b\s+c/);
    // The output must NOT contain consecutive newlines.
    expect(out.textContent).not.toMatch(/\n\n/);
  });
});

describe('RemoveEmptyLinesPage — runner contracts', () => {
  it('drops empty + whitespace-only lines', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.remove_empty_lines',
      inputs: { text: 'a\n\nb\n   \nc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a\nb\nc');
  });

  it('preserves non-empty content verbatim (no per-line trim)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.remove_empty_lines',
      inputs: { text: '  hello  \n\n  world  ' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('  hello  \n  world  ');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.remove_empty_lines', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('RemoveEmptyLinesPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).remove_empty_lines as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'text_placeholder', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
