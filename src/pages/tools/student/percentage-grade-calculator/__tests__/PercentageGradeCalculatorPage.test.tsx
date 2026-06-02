// Smoke tests for student.percentage_grade_calculator.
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

import PercentageGradeCalculatorPage from '@/pages/tools/student/percentage-grade-calculator/PercentageGradeCalculatorPage';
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
const TOOL: PublicTool = { id: 'student.percentage_grade_calculator', slug: 'percentage-grade-calculator', category_id: 'cat_student', name: 'Percentage & Grade Calculator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/percentage-grade-calculator']}>
        <PercentageGradeCalculatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('PercentageGradeCalculatorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.percentage_grade_calculator']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Percentage.+Grade/i, level: 1 })).toBeInTheDocument();
  });
  it('shows empty state until marks are entered', () => {
    renderPage();
    expect(screen.getByTestId('pgc-empty')).toBeInTheDocument();
  });
  it('computes 92/100 → 92% → A on US scale (≥90 threshold)', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('pgc-marks'), { target: { value: '92' } });
    expect(screen.getByTestId('pgc-result-percentage').textContent).toBe('92.00%');
    expect(screen.getByTestId('pgc-result-grade').textContent).toBe('A');
  });

  it('computes 85/100 → 85% → B on US scale (80-89 band)', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('pgc-marks'), { target: { value: '85' } });
    expect(screen.getByTestId('pgc-result-percentage').textContent).toBe('85.00%');
    expect(screen.getByTestId('pgc-result-grade').textContent).toBe('B');
  });
  it('computes 35/100 → 35% → F on US scale', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('pgc-marks'), { target: { value: '35' } });
    expect(screen.getByTestId('pgc-result-percentage').textContent).toBe('35.00%');
    expect(screen.getByTestId('pgc-result-grade').textContent).toBe('F');
  });
  it('rejects invalid totals (zero or negative)', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('pgc-marks'), { target: { value: '50' } });
    fireEvent.change(screen.getByTestId('pgc-total'), { target: { value: '0' } });
    expect(screen.getByTestId('pgc-empty')).toBeInTheDocument();
  });
  it('locale parity — every key the page reads exists', () => {
    const block = (toolsEn as Record<string, unknown>).percentage_grade_calculator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'marks_label', 'total_label', 'system_label', 'percentage_label', 'grade_label', 'empty']) {
      expect(block).toHaveProperty(k);
    }
  });
});
