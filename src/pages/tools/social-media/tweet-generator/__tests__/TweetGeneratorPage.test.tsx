// Smoke tests for Tweet Generator (social_media.tweet_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import TweetGeneratorPage from '@/pages/tools/social-media/tweet-generator/TweetGeneratorPage';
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
const TOOL: PublicTool = { id: 'social_media.tweet_generator', slug: 'tweet-generator', category_id: 'c', name: 'Tweet Generator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 80, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={makeI18n()}>
        <MemoryRouter initialEntries={['/tools/social-media/tweet-generator']}>
          <TweetGeneratorPage category={CAT} tool={TOOL} />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('TweetGeneratorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['social_media.tweet_generator']).toBeDefined(); });
  it('renders header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Tweet/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the AI-write / mockup mode toggle', async () => {
    renderPage();
    expect(await screen.findByTestId('tg-mode-write')).toBeInTheDocument();
    expect(await screen.findByTestId('tg-mode-mockup')).toBeInTheDocument();
  });
  it('switches to the tweet mockup and shows the live card', async () => {
    renderPage();
    fireEvent.click(await screen.findByTestId('tg-mode-mockup'));
    expect(await screen.findByTestId('tg-preview')).toBeInTheDocument();
    expect(await screen.findByTestId('tg-body')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).tweet_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'mode_write', 'body_label']) expect(block).toHaveProperty(k);
  });
});
