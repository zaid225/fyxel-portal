// Smoke tests for Instagram Bio Counter (social_media.instagram_bio_counter).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import InstagramBioCounterPage from '@/pages/tools/social-media/instagram-bio-counter/InstagramBioCounterPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'social-media', name: 'Social Media', icon: 'AtSign', description: '', sort_order: 80, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'social_media.instagram_bio_counter', slug: 'instagram-bio-counter', category_id: 'c', name: 'Instagram Bio Counter', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 80, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/social-media/instagram-bio-counter']}>
        <InstagramBioCounterPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('InstagramBioCounterPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['social_media.instagram_bio_counter']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Instagram/i, level: 1 })).toBeInTheDocument();
  });
  it('counts a sample bio', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('ibc-text') as HTMLTextAreaElement, { target: { value: 'Hello world!' } });
    await user.click(screen.getByTestId('ibc-run'));
    await waitFor(() => expect(screen.getByTestId('ibc-raw')).toBeInTheDocument(), { timeout: 2000 });
  });
  it('runner returns ok=true', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('social-media-runner');
    const result = await r!.run({ toolId: 'social_media.instagram_bio_counter', inputs: { text: 'hi' } });
    expect(result.ok).toBe(true);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).instagram_bio_counter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'raw_chip']) expect(block).toHaveProperty(k);
  });
});
