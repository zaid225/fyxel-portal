import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CaesarCipherPage from '@/pages/tools/encoding-security/caesar-cipher/CaesarCipherPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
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
  id: 'cat_es', slug: 'encoding-security', name: 'Encoding & Security', icon: 'Lock',
  description: 'Encoding tools.', sort_order: 40, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'encoding_security.caesar_cipher', slug: 'caesar-cipher', category_id: 'cat_es',
  name: 'Caesar Cipher', description_md: 'Caesar.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 35, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/caesar-cipher']}>
        <CaesarCipherPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CaesarCipherPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.caesar_cipher']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('encoding-security', 'caesar-cipher')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Caesar Cipher/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: encode shift=3 maps "abc" → "def"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const result = await runner!.run({
      toolId: 'encoding_security.caesar_cipher',
      inputs: { text: 'abc', shift: 3, mode: 'encode' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('def');
  });
  it('runner-direct: decode shift=3 maps "def" → "abc"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const result = await runner!.run({
      toolId: 'encoding_security.caesar_cipher',
      inputs: { text: 'def', shift: 3, mode: 'decode' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('abc');
  });
  it('runner-direct: encode then decode is identity', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const enc = await runner!.run({ toolId: 'encoding_security.caesar_cipher', inputs: { text: 'Hello, World!', shift: 7 } });
    if (!enc.ok) throw new Error('expected ok=true');
    const dec = await runner!.run({ toolId: 'encoding_security.caesar_cipher', inputs: { text: enc.outputs.text as string, shift: 7, mode: 'decode' } });
    if (!dec.ok) throw new Error('expected ok=true');
    expect(dec.outputs.text).toBe('Hello, World!');
  });
  it('exposes locale leaf keys + 2 mode options', () => {
    const block = (toolsEn as Record<string, unknown>).caesar_cipher as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'text_label', 'shift_label', 'mode_label', 'mode_options']) expect(block).toHaveProperty(k);
    const modes = block.mode_options as Record<string, string>;
    for (const m of ['encode', 'decode']) expect(modes).toHaveProperty(m);
  });
});
