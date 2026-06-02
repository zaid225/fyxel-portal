// Smoke tests for text.ai_grammar_spell_checker.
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

import AiGrammarSpellCheckerPage from '@/pages/tools/text/ai-grammar-spell-checker/AiGrammarSpellCheckerPage';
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
const TOOL: PublicTool = { id: 'text.ai_grammar_spell_checker', slug: 'ai-grammar-spell-checker', category_id: 'cat_text', name: 'AI Grammar & Spell Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 99, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/text/ai-grammar-spell-checker']}>
        <AiGrammarSpellCheckerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('AiGrammarSpellCheckerPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.ai_grammar_spell_checker']).toBeDefined();
  });
  it('has SYSTEM_PROMPT entry', () => {
    expect(SYSTEM_PROMPTS['text.ai_grammar_spell_checker']).toBeDefined();
  });
  it('renders heading and textarea', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Grammar/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('ags-text')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ai_grammar_spell_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
