// Smoke tests for Hash Generator page (encoding_security.hash_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HashGeneratorPage from '@/pages/tools/encoding-security/hash-generator/HashGeneratorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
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
const CAT: PublicCategory = { id: 'c', slug: 'encoding-security', name: 'ES', icon: 'Lock', description: '', sort_order: 50, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'encoding_security.hash_generator', slug: 'hash-generator', category_id: 'c', name: 'Hash Generator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 50, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/encoding-security/hash-generator']}>
        <HashGeneratorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('HashGeneratorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['encoding_security.hash_generator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Hash Generator/i, level: 1 })).toBeInTheDocument();
  });
  it('generates SHA-256 of "abc"', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('hash-gen-text') as HTMLTextAreaElement, { target: { value: 'abc' } });
    await user.click(screen.getByTestId('hash-gen-run'));
    await waitFor(() => expect(screen.getByTestId('hash-gen-output')).toBeInTheDocument(), { timeout: 2000 });
    // SHA-256("abc") = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad
    expect(screen.getByTestId('hash-gen-output').textContent).toContain('ba7816bf8f01cfea');
  });
  it('runner returns 64-char hex for SHA-256', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('encoding_security-runner');
    const result = await r!.run({ toolId: 'encoding_security.hash_generator', inputs: { text: 'abc', algorithm: 'SHA-256' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect((result.outputs.hash as string).length).toBe(64);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).hash_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'algo_label']) expect(block).toHaveProperty(k);
  });
});
