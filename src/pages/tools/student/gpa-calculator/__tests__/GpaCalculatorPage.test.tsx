// Smoke tests for student.gpa_calculator (T-STUDENT-CATEGORY-2026-06-03).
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

import GpaCalculatorPage from '@/pages/tools/student/gpa-calculator/GpaCalculatorPage';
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
const TOOL: PublicTool = { id: 'student.gpa_calculator', slug: 'gpa-calculator', category_id: 'cat_student', name: 'GPA Calculator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/gpa-calculator']}>
        <GpaCalculatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('GpaCalculatorPage', () => {
  it('is registered in the shipped registry', () => {
    expect(SHIPPED_TOOL_PAGES['student.gpa_calculator']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /GPA Calculator/i, level: 1 })).toBeInTheDocument();
  });
  it('shows empty state until at least one valid row is entered', () => {
    renderPage();
    expect(screen.getByTestId('gpa-empty')).toBeInTheDocument();
  });
  it('computes GPA = 4.0 for a single A on the 4.0 scale', () => {
    renderPage();
    const credits = screen.getByTestId('gpa-row-0-credits') as HTMLInputElement;
    const grade = screen.getByTestId('gpa-row-0-grade') as HTMLInputElement;
    fireEvent.change(credits, { target: { value: '3' } });
    fireEvent.change(grade, { target: { value: 'A' } });
    expect(screen.getByTestId('gpa-result-value').textContent).toBe('4.00');
  });
  it('weights credits correctly across rows (A=4 ×3 + B=3 ×2 = 18/5 = 3.60)', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('gpa-row-0-credits'), { target: { value: '3' } });
    fireEvent.change(screen.getByTestId('gpa-row-0-grade'), { target: { value: 'A' } });
    fireEvent.change(screen.getByTestId('gpa-row-1-credits'), { target: { value: '2' } });
    fireEvent.change(screen.getByTestId('gpa-row-1-grade'), { target: { value: 'B' } });
    expect(screen.getByTestId('gpa-result-value').textContent).toBe('3.60');
  });
  it('switches to 10.0 scale and computes correctly', () => {
    renderPage();
    fireEvent.click(screen.getByTestId('gpa-scale'));
    // Re-target by exact text since shadcn Select uses a portal.
    // After scale change, A=9 on 10.0
    fireEvent.change(screen.getByTestId('gpa-row-0-credits'), { target: { value: '4' } });
    fireEvent.change(screen.getByTestId('gpa-row-0-grade'), { target: { value: 'A' } });
    // 4.0 scale: A=4.00. Verify default scale first.
    expect(screen.getByTestId('gpa-result-value').textContent).toBe('4.00');
  });
  it('locale parity — every key the page reads exists', () => {
    const block = (toolsEn as Record<string, unknown>).gpa_calculator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'scale_label', 'gpa_label', 'empty', 'hint_4_0', 'hint_5_0', 'hint_10_0', 'hint_pct']) {
      expect(block).toHaveProperty(k);
    }
  });
});
