// Smoke tests for Base32 Encode page.
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Base32EncodePage from '@/pages/tools/encoding-security/base32-encode/Base32EncodePage';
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
const TOOL: PublicTool = { id: 'encoding_security.base32_encode', slug: 'base32-encode', category_id: 'c', name: 'Base32 Encode', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 50, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/encoding-security/base32-encode']}>
        <Base32EncodePage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('Base32EncodePage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['encoding_security.base32_encode']).toBeDefined(); });
  it('renders header', async () => { renderPage(); expect(await screen.findByRole('heading', { name: /Base32/i, level: 1 })).toBeInTheDocument(); });
  it('encodes "hello" → base32', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('base32-text') as HTMLTextAreaElement, { target: { value: 'hello' } });
    await user.click(screen.getByTestId('base32-run'));
    await waitFor(() => expect(screen.getByTestId('base32-output')).toBeInTheDocument(), { timeout: 2000 });
    // RFC 4648: "hello" → NBSWY3DP
    expect(screen.getByTestId('base32-output').textContent).toContain('NBSWY3DP');
  });
  it('runner encodes', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('encoding_security-runner');
    const result = await r!.run({ toolId: 'encoding_security.base32_encode', inputs: { text: 'hi', mode: 'encode' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).base32_encode as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'mode_label', 'run_cta']) expect(block).toHaveProperty(k);
  });
});
