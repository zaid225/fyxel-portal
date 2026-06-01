// Smoke tests for the Whitespace Remover page (TOOL-text.whitespace_remover).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import WhitespaceRemoverPage from '@/pages/tools/text/whitespace-remover/WhitespaceRemoverPage';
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
  id: 'text.whitespace_remover', slug: 'whitespace-remover', category_id: 'cat_text',
  name: 'Whitespace Remover', description_md: 'Strip whitespace by mode.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 6, is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/whitespace-remover']}>
        <WhitespaceRemoverPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('WhitespaceRemoverPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.whitespace_remover']).toBeDefined();
    expect(getShippedToolPage('text.whitespace_remover')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(48);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'whitespace-remover')).not.toBeNull();
  });
});

describe('WhitespaceRemoverPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Whitespace Remover/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('whitespace-remover-output-placeholder')).toBeInTheDocument();
  });
});

describe('WhitespaceRemoverPage — happy path', () => {
  it('strips ALL whitespace with the default mode', async () => {
    const user = userEvent.setup();
    renderPage();
    const ta = await screen.findByTestId<HTMLTextAreaElement>('whitespace-remover-text');
    await user.type(ta, 'a b{Enter}c  d');
    await user.click(screen.getByTestId('whitespace-remover-run'));
    const out = await screen.findByTestId('whitespace-remover-output');
    expect(out).toHaveTextContent('abcd');
  });
});

describe('WhitespaceRemoverPage — runner contracts', () => {
  it('mode=all strips every whitespace byte', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.whitespace_remover',
      inputs: { text: 'a b\nc\td', mode: 'all' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('abcd');
  });

  it('mode=trim trims each line and preserves line structure', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.whitespace_remover',
      inputs: { text: '  hello  \n  world  ', mode: 'trim' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('hello\nworld');
  });

  it('mode=collapse replaces runs of spaces/tabs with a single space (preserves newlines)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.whitespace_remover',
      inputs: { text: 'a   b\nc\t\td', mode: 'collapse' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a b\nc d');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.whitespace_remover', inputs: { mode: 'all' } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('WhitespaceRemoverPage — locale parity', () => {
  it('exposes leaf keys and 3 mode options', () => {
    const block = (toolsEn as Record<string, unknown>).whitespace_remover as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'mode_label', 'mode_help', 'mode_options']) {
      expect(block).toHaveProperty(k);
    }
    const modes = block.mode_options as Record<string, string>;
    for (const m of ['all', 'trim', 'collapse']) {
      expect(modes).toHaveProperty(m);
    }
  });
});
