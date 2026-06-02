// Smoke tests for student.fraction_decimal_converter.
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

import FractionDecimalConverterPage from '@/pages/tools/student/fraction-decimal-converter/FractionDecimalConverterPage';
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
const TOOL: PublicTool = { id: 'student.fraction_decimal_converter', slug: 'fraction-decimal-converter', category_id: 'cat_student', name: 'Fraction Decimal Converter', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/fraction-decimal-converter']}>
        <FractionDecimalConverterPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('FractionDecimalConverterPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.fraction_decimal_converter']).toBeDefined();
  });
  it('renders the heading + 3 tabs', () => {
    renderPage();
    expect(screen.getByTestId('fdc-tabs')).toBeInTheDocument();
    expect(screen.getByTestId('fdc-tab-frac2dec')).toBeInTheDocument();
    expect(screen.getByTestId('fdc-tab-dec2frac')).toBeInTheDocument();
    expect(screen.getByTestId('fdc-tab-simplify')).toBeInTheDocument();
  });
  it('computes 3/4 → 0.75 (default input)', () => {
    renderPage();
    expect(screen.getByTestId('fdc-frac-result-value').textContent).toBe('0.75');
  });
  it('parses a mixed number 1 3/4 → 1.75', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('fdc-frac-input'), { target: { value: '1 3/4' } });
    expect(screen.getByTestId('fdc-frac-result-value').textContent).toBe('1.75');
  });
  it('shows parse error on malformed input', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('fdc-frac-input'), { target: { value: 'not a fraction' } });
    expect(screen.getByTestId('fdc-frac-error')).toBeInTheDocument();
  });
  it('shows zero-divisor error for 1/0', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('fdc-frac-input'), { target: { value: '1/0' } });
    expect(screen.getByTestId('fdc-frac-error')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).fraction_decimal_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'tab_frac2dec', 'tab_dec2frac', 'tab_simplify', 'simplified', 'parse_error', 'zero_div']) {
      expect(block).toHaveProperty(k);
    }
  });
});
