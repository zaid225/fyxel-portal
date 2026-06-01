// Smoke tests for the Reverse Lines page (TOOL-text.reverse_lines).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ReverseLinesPage from '@/pages/tools/text/reverse-lines/ReverseLinesPage';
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
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_text', slug: 'text', name: 'Text Tools', icon: 'Type',
  description: 'Text manipulation utilities.', sort_order: 10,
  is_active: true, metadata: null, tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'text.reverse_lines', slug: 'reverse-lines', category_id: 'cat_text',
  name: 'Reverse Lines', description_md: 'Reverse the order of lines.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 4, is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/reverse-lines']}>
        <ReverseLinesPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined },
      configurable: true,
    });
  }
});

describe('ReverseLinesPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.reverse_lines']).toBeDefined();
    expect(getShippedToolPage('text.reverse_lines')).toBeDefined();
  });

  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(48);
  });

  it('resolves via fallback-manifest', () => {
    const fb = findShippedToolFallback('text', 'reverse-lines');
    expect(fb).not.toBeNull();
    expect(fb?.tool.id).toBe('text.reverse_lines');
  });
});

describe('ReverseLinesPage — render', () => {
  it('renders the tool header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Reverse Lines/i, level: 1 })).toBeInTheDocument();
  });

  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('reverse-lines-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('reverse-lines-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reverse-lines-error')).not.toBeInTheDocument();
  });
});

describe('ReverseLinesPage — happy path', () => {
  it('reverses 3 lines', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('reverse-lines-text');
    await user.type(ta, 'alpha{Enter}beta{Enter}gamma');
    await user.click(screen.getByTestId('reverse-lines-run'));
    const out = await screen.findByTestId('reverse-lines-output');
    expect(out).toHaveTextContent(/gamma\s+beta\s+alpha/);
    expect(screen.queryByTestId('reverse-lines-error')).not.toBeInTheDocument();
  });
});

describe('ReverseLinesPage — runner contracts', () => {
  it('reverses line order joined by \\n', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.reverse_lines',
      inputs: { text: 'one\ntwo\nthree' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('three\ntwo\none');
  });

  it('normalises CRLF to LF on output', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.reverse_lines',
      inputs: { text: 'a\r\nb\r\nc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('c\nb\na');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.reverse_lines',
      // @ts-expect-error — exercise requireString
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('ReverseLinesPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).reverse_lines as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'text_placeholder', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
