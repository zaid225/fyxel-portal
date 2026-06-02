// Smoke tests for student.essay_word_counter_readability.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import EssayWordCounterReadabilityPage from '@/pages/tools/student/essay-word-counter-readability/EssayWordCounterReadabilityPage';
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
const CAT: PublicCategory = { id: 'cat_student', slug: 'student', name: 'Student & Academic', icon: 'GraduationCap', description: '', sort_order: 125, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'student.essay_word_counter_readability', slug: 'essay-word-counter-readability', category_id: 'cat_student', name: 'Essay Word Counter + Readability', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/essay-word-counter-readability']}>
        <EssayWordCounterReadabilityPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('EssayWordCounterReadabilityPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.essay_word_counter_readability']).toBeDefined();
  });
  it('shows empty state until text is entered', () => {
    renderPage();
    expect(screen.getByTestId('essay-empty')).toBeInTheDocument();
  });
  it('counts words for a short paragraph', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('essay-text'), {
      target: { value: 'The quick brown fox jumps over the lazy dog.' },
    });
    expect(screen.getByTestId('essay-words').textContent).toContain('9');
    expect(screen.getByTestId('essay-sentences').textContent).toContain('1');
  });
  it('renders all three readability scores for a multi-sentence text', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('essay-text'), {
      target: { value: 'Cats sleep. Dogs run. Birds fly fast across the open sky.' },
    });
    expect(screen.getByTestId('essay-flesch-ease')).toBeInTheDocument();
    expect(screen.getByTestId('essay-flesch-kincaid')).toBeInTheDocument();
    expect(screen.getByTestId('essay-gunning-fog')).toBeInTheDocument();
  });
  it('shows a Flesch reading-ease band badge', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('essay-text'), {
      target: { value: 'A short sentence. Another short one.' },
    });
    expect(screen.getByTestId('essay-flesch-band')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).essay_word_counter_readability as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'words', 'sentences', 'paragraphs', 'flesch_ease', 'flesch_kincaid', 'gunning_fog', 'empty']) {
      expect(block).toHaveProperty(k);
    }
  });
});
