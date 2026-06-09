// Smoke tests for student.graphing_calculator.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// jsdom canvas getContext returns null by default — stub it so the page
// effect doesn't blow up on mount.
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = function (): CanvasRenderingContext2D {
    return {
      clearRect: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {},
      stroke: () => {}, fillRect: () => {}, drawImage: () => {},
      strokeStyle: '', lineWidth: 0, fillStyle: '',
    } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import GraphingCalculatorPage from '@/pages/tools/student/graphing-calculator/GraphingCalculatorPage';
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
const TOOL: PublicTool = { id: 'student.graphing_calculator', slug: 'graphing-calculator', category_id: 'cat_student', name: 'Graphing Calculator', description_md: '', input_type: 'form', output_type: 'image', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/graphing-calculator']}>
        <GraphingCalculatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('GraphingCalculatorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.graphing_calculator']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Graphing Calculator/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the default equations', () => {
    renderPage();
    expect(screen.getByTestId('gc-eq-0')).toBeInTheDocument();
    expect(screen.getByTestId('gc-eq-1')).toBeInTheDocument();
  });
  it('renders the canvas', () => {
    renderPage();
    expect(screen.getByTestId('gc-canvas')).toBeInTheDocument();
  });
  it('shows the view range chip', () => {
    renderPage();
    expect(screen.getByTestId('gc-range')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).graphing_calculator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'placeholder', 'plot_heading', 'reset']) {
      expect(block).toHaveProperty(k);
    }
  });
});
