// Smoke tests for student.scientific_calculator.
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

import ScientificCalculatorPage, { evaluate } from '@/pages/tools/student/scientific-calculator/ScientificCalculatorPage';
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
const CAT: PublicCategory = { id: 'cat_student', slug: 'student', name: 'Student', icon: 'GraduationCap', description: '', sort_order: 125, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'student.scientific_calculator', slug: 'scientific-calculator', category_id: 'cat_student', name: 'Scientific Calculator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/scientific-calculator']}>
        <ScientificCalculatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('ScientificCalculatorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.scientific_calculator']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Scientific Calculator/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the expression input', () => {
    renderPage();
    expect(screen.getByTestId('sci-expr')).toBeInTheDocument();
  });
  it('evaluates a simple expression', () => {
    expect(evaluate('1 + 2 * 3', { mode: 'rad', mem: 0 })).toBe(7);
  });
  it('respects parens', () => {
    expect(evaluate('(1 + 2) * 3', { mode: 'rad', mem: 0 })).toBe(9);
  });
  it('handles trig in degree mode', () => {
    const v = evaluate('sin(30)', { mode: 'deg', mem: 0 });
    expect(v).toBeCloseTo(0.5, 6);
  });
  it('handles exponent (right-assoc)', () => {
    expect(evaluate('2^3^2', { mode: 'rad', mem: 0 })).toBe(512);
  });
  it('handles factorial postfix', () => {
    expect(evaluate('5!', { mode: 'rad', mem: 0 })).toBe(120);
  });
  it('rejects empty expression', () => {
    expect(() => evaluate('', { mode: 'rad', mem: 0 })).toThrow();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).scientific_calculator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'placeholder', 'history_heading', 'history_empty']) {
      expect(block).toHaveProperty(k);
    }
  });
});
