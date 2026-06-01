import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AsciiToHexPage from '@/pages/tools/encoding-security/ascii-to-hex/AsciiToHexPage';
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
  id: 'encoding_security.ascii_to_hex', slug: 'ascii-to-hex', category_id: 'cat_es',
  name: 'ASCII to Hex', description_md: 'ASCII → hex.',
  input_type: 'text', output_type: 'hex', plan_gate: 'free',
  metadata: null, sort_order: 32, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/ascii-to-hex']}>
        <AsciiToHexPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('AsciiToHexPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.ascii_to_hex']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('encoding-security', 'ascii-to-hex')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /ASCII to Hex/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: ASCII → space-separated hex', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const result = await runner!.run({
      toolId: 'encoding_security.ascii_to_hex',
      inputs: { text: 'Hi' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.hex).toBe('48 69');
  });
  it('runner-direct: non-ASCII → VALIDATION_FAILED with position', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('encoding_security-runner');
    const result = await runner!.run({
      toolId: 'encoding_security.ascii_to_hex',
      inputs: { text: 'Hi€' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/position\s+2/i);
  });
  it('exposes locale leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).ascii_to_hex as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'text_label', 'help']) expect(block).toHaveProperty(k);
  });
});
