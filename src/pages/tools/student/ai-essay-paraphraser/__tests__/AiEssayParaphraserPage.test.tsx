// Smoke tests for student.ai_essay_paraphraser.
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

import AiEssayParaphraserPage from '@/pages/tools/student/ai-essay-paraphraser/AiEssayParaphraserPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { SYSTEM_PROMPTS, MODEL_ROUTING } from '@/lib/runners/ai-runner';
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
const CAT: PublicCategory = { id: 'cat_student', slug: 'student', name: 'Student', icon: 'GraduationCap', description: '', sort_order: 125, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'student.ai_essay_paraphraser', slug: 'ai-essay-paraphraser', category_id: 'cat_student', name: 'Essay Paraphraser', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 130, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/ai-essay-paraphraser']}>
        <AiEssayParaphraserPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('AiEssayParaphraserPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.ai_essay_paraphraser']).toBeDefined();
  });
  it('has an SYSTEM_PROMPT + MODEL_ROUTING entry', () => {
    expect(SYSTEM_PROMPTS['student.ai_essay_paraphraser']).toBeDefined();
    expect(MODEL_ROUTING['student.ai_essay_paraphraser']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Essay Paraphraser/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the textarea and tone select', () => {
    renderPage();
    expect(screen.getByTestId('aep-text')).toBeInTheDocument();
    expect(screen.getByTestId('aep-tone')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ai_essay_paraphraser as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'tone_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
