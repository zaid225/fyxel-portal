// Smoke tests for the Morse Encode page (TOOL-text.morse_encode).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import MorseEncodePage from '@/pages/tools/text/morse-encode/MorseEncodePage';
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
  id: 'text.morse_encode', slug: 'morse-encode', category_id: 'cat_text',
  name: 'Morse Encode', description_md: 'Encode to Morse.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 11, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/morse-encode']}>
        <MorseEncodePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('MorseEncodePage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.morse_encode']).toBeDefined();
    expect(getShippedToolPage('text.morse_encode')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(56);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'morse-encode')).not.toBeNull();
  });
});

describe('MorseEncodePage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Morse Encode/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('morse-encode-output-placeholder')).toBeInTheDocument();
  });
});

describe('MorseEncodePage — happy path', () => {
  it('encodes "SOS" to "... --- ..."', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('morse-encode-text'), 'SOS');
    await user.click(screen.getByTestId('morse-encode-run'));
    const out = await screen.findByTestId('morse-encode-output');
    expect(out).toHaveTextContent('... --- ...');
  });
});

describe('MorseEncodePage — runner contracts', () => {
  it('uppercases input before lookup (sos → SOS)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.morse_encode',
      inputs: { text: 'sos' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('... --- ...');
  });

  it('uses "/" between words', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.morse_encode',
      inputs: { text: 'HI YOU' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // H = ...., I = .., Y = -.--, O = ---, U = ..-
    expect(result.outputs.text).toBe('.... .. / -.-- --- ..-');
  });

  it('drops unmapped characters silently', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.morse_encode',
      inputs: { text: 'A🚀B' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // .- and -... should both appear in order; the rocket emoji is dropped.
    const out = result.outputs.text as string;
    expect(out).toContain('.-');
    expect(out).toContain('-...');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.morse_encode', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('MorseEncodePage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).morse_encode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'text_placeholder', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
