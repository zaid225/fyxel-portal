// Smoke tests for the Tab to Space page (TOOL-text.tab_to_space).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TabToSpacePage from '@/pages/tools/text/tab-to-space/TabToSpacePage';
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
  id: 'text.tab_to_space', slug: 'tab-to-space', category_id: 'cat_text',
  name: 'Tab / Space Converter', description_md: 'Tabs ↔ spaces.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 15, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/tab-to-space']}>
        <TabToSpacePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('TabToSpacePage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.tab_to_space']).toBeDefined();
    expect(getShippedToolPage('text.tab_to_space')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(56);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'tab-to-space')).not.toBeNull();
  });
});

describe('TabToSpacePage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Tab.*Space/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('tab-to-space-output-placeholder')).toBeInTheDocument();
  });
});

describe('TabToSpacePage — runner contracts', () => {
  it('default mode=tab_to_space, width=4 → tab becomes 4 spaces', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.tab_to_space',
      inputs: { text: 'a\tb' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a    b');
  });

  it('width=2 → tab becomes 2 spaces', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.tab_to_space',
      inputs: { text: 'a\tb', width: 2 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a  b');
  });

  it('mode=space_to_tab reverses the conversion', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.tab_to_space',
      inputs: { text: 'a    b', mode: 'space_to_tab', width: 4 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('a\tb');
  });

  it('width clamps below MIN=1 and above MAX=16', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const r1 = await runner!.run({
      toolId: 'text.tab_to_space',
      inputs: { text: 'a\tb', width: 0 },
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) throw new Error('expected ok=true');
    expect(r1.outputs.text).toBe('a b'); // clamped to 1

    const r2 = await runner!.run({
      toolId: 'text.tab_to_space',
      inputs: { text: 'a\tb', width: 999 },
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) throw new Error('expected ok=true');
    expect((r2.outputs.text as string).length).toBe(1 + 16 + 1); // a + 16 spaces + b (clamped to 16)
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.tab_to_space', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('TabToSpacePage — locale parity', () => {
  it('exposes leaf keys + 2 mode options', () => {
    const block = (toolsEn as Record<string, unknown>).tab_to_space as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'mode_label', 'mode_options', 'width_label', 'width_help']) {
      expect(block).toHaveProperty(k);
    }
    const modes = block.mode_options as Record<string, string>;
    for (const m of ['tab_to_space', 'space_to_tab']) {
      expect(modes).toHaveProperty(m);
    }
  });
});
