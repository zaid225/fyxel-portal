// Smoke tests for text.ai_paraphraser.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class Stub { observe(): void {} unobserve(): void {} disconnect(): void {} }
    (globalThis as unknown as { ResizeObserver: typeof Stub }).ResizeObserver = Stub;
  }
});

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import AiParaphraserPage from '@/pages/tools/text/ai-paraphraser/AiParaphraserPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { SYSTEM_PROMPTS } from '@/lib/runners/ai-runner';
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
const CAT: PublicCategory = { id: 'cat_text', slug: 'text', name: 'Text', icon: 'Type', description: '', sort_order: 10, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'text.ai_paraphraser', slug: 'ai-paraphraser', category_id: 'cat_text', name: 'AI Paraphraser', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 99, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/text/ai-paraphraser']}>
        <AiParaphraserPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('AiParaphraserPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.ai_paraphraser']).toBeDefined();
  });
  it('has SYSTEM_PROMPT entry', () => {
    expect(SYSTEM_PROMPTS['text.ai_paraphraser']).toBeDefined();
  });
  it('renders heading and tone select', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /AI Paraphraser/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('aip-tone')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ai_paraphraser as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'tone_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
