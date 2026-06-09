// Smoke tests for student.ai_study_notes_summarizer.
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

import AiStudyNotesSummarizerPage from '@/pages/tools/student/ai-study-notes-summarizer/AiStudyNotesSummarizerPage';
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
const CAT: PublicCategory = { id: 'cat_student', slug: 'student', name: 'Student', icon: 'GraduationCap', description: '', sort_order: 125, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'student.ai_study_notes_summarizer', slug: 'ai-study-notes-summarizer', category_id: 'cat_student', name: 'Study Notes Summarizer', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 133, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/ai-study-notes-summarizer']}>
        <AiStudyNotesSummarizerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('AiStudyNotesSummarizerPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.ai_study_notes_summarizer']).toBeDefined();
  });
  it('has SYSTEM_PROMPT entry', () => {
    expect(SYSTEM_PROMPTS['student.ai_study_notes_summarizer']).toBeDefined();
  });
  it('renders heading and textarea', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Study Notes Summarizer/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('asn-text')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).ai_study_notes_summarizer as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label']) {
      expect(block).toHaveProperty(k);
    }
  });
});
