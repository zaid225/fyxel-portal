// Smoke tests for student.plagiarism_checker_basic.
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

import PlagiarismCheckerBasicPage from '@/pages/tools/student/plagiarism-checker-basic/PlagiarismCheckerBasicPage';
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
const TOOL: PublicTool = { id: 'student.plagiarism_checker_basic', slug: 'plagiarism-checker-basic', category_id: 'cat_student', name: 'Plagiarism Checker (basic)', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/plagiarism-checker-basic']}>
        <PlagiarismCheckerBasicPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('PlagiarismCheckerBasicPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.plagiarism_checker_basic']).toBeDefined();
  });
  it('shows empty state until both texts entered', () => {
    renderPage();
    expect(screen.getByTestId('plag-empty')).toBeInTheDocument();
  });
  it('detects 100% similarity for identical text', () => {
    renderPage();
    const sample = 'The quick brown fox jumps over the lazy dog and runs into the forest happily.';
    fireEvent.change(screen.getByTestId('plag-text-a'), { target: { value: sample } });
    fireEvent.change(screen.getByTestId('plag-text-b'), { target: { value: sample } });
    expect(screen.getByTestId('plag-verdict')).toBeInTheDocument();
    expect(screen.getByTestId('plag-overall-pct').textContent).toBe('100.0%');
  });
  it('detects low similarity for unrelated text', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('plag-text-a'), { target: { value: 'Cats love sunlight and napping in cardboard boxes for hours every day.' } });
    fireEvent.change(screen.getByTestId('plag-text-b'), { target: { value: 'Quantum physics describes the behavior of subatomic particles at very small scales.' } });
    expect(screen.getByTestId('plag-verdict')).toBeInTheDocument();
    const pct = Number(screen.getByTestId('plag-overall-pct').textContent?.replace('%', ''));
    expect(pct).toBeLessThan(10);
  });
  it('lists shared phrases when there is overlap', () => {
    renderPage();
    const text = 'The quick brown fox jumps over the lazy dog and runs into the green forest.';
    fireEvent.change(screen.getByTestId('plag-text-a'), { target: { value: text } });
    fireEvent.change(screen.getByTestId('plag-text-b'), { target: { value: text } });
    expect(screen.getByTestId('plag-shared-list')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).plagiarism_checker_basic as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_a_label', 'text_b_label', 'shingle_label', 'privacy_chip', 'empty']) {
      expect(block).toHaveProperty(k);
    }
  });
});
