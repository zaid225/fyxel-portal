// Smoke tests for student.timetable_builder.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Radix <Select> + others depend on ResizeObserver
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

import TimetableBuilderPage from '@/pages/tools/student/timetable-builder/TimetableBuilderPage';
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
const TOOL: PublicTool = { id: 'student.timetable_builder', slug: 'timetable-builder', category_id: 'cat_student', name: 'Timetable Builder', description_md: '', input_type: 'form', output_type: 'image', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/timetable-builder']}>
        <TimetableBuilderPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('TimetableBuilderPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.timetable_builder']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Timetable/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the grid', () => {
    renderPage();
    expect(screen.getByTestId('tb-grid')).toBeInTheDocument();
  });
  it('renders the empty state', () => {
    renderPage();
    expect(screen.getByTestId('tb-empty')).toBeInTheDocument();
  });
  it('adds a block when subject and times are valid', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('tb-subject'), { target: { value: 'Math' } });
    fireEvent.click(screen.getByTestId('tb-add'));
    // Block now exists somewhere with text "Math"
    expect(screen.getAllByText(/Math/).length).toBeGreaterThan(0);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).timetable_builder as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'subject', 'day_monday', 'time', 'export_png']) {
      expect(block).toHaveProperty(k);
    }
  });
});
