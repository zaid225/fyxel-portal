import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Rot13CipherPage from '@/pages/tools/encoding-security/rot13-cipher/Rot13CipherPage';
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
  id: 'encoding_security.rot13_cipher', slug: 'rot13-cipher', category_id: 'cat_es',
  name: 'ROT13 Cipher', description_md: 'ROT13.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 34, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/rot13-cipher']}>
        <Rot13CipherPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('Rot13CipherPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.rot13_cipher']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('encoding-security', 'rot13-cipher')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /ROT13/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: default shift=13 maps "Hello" → "Uryyb"', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const result = await runner!.run({
      toolId: 'encoding_security.rot13_cipher',
      inputs: { text: 'Hello' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('Uryyb');
  });
  it('runner-direct: self-inverse — running twice returns original', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const r1 = await runner!.run({ toolId: 'encoding_security.rot13_cipher', inputs: { text: 'Hello, World!' } });
    if (!r1.ok) throw new Error('expected ok=true');
    const r2 = await runner!.run({ toolId: 'encoding_security.rot13_cipher', inputs: { text: r1.outputs.text as string } });
    if (!r2.ok) throw new Error('expected ok=true');
    expect(r2.outputs.text).toBe('Hello, World!');
  });
  it('runner-direct: non-letters pass through', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const result = await runner!.run({
      toolId: 'encoding_security.rot13_cipher',
      inputs: { text: '123!@#' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('123!@#');
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).rot13_cipher as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'text_label', 'shift_label', 'shift_help']) expect(block).toHaveProperty(k);
  });
});
