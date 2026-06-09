// Smoke tests for student.mind_map_basic.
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

import MindMapBasicPage from '@/pages/tools/student/mind-map-basic/MindMapBasicPage';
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
const TOOL: PublicTool = { id: 'student.mind_map_basic', slug: 'mind-map-basic', category_id: 'cat_student', name: 'Mind Map Builder', description_md: '', input_type: 'form', output_type: 'image', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/mind-map-basic']}>
        <MindMapBasicPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('MindMapBasicPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.mind_map_basic']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Mind Map/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the SVG', () => {
    renderPage();
    expect(screen.getByTestId('mm-svg')).toBeInTheDocument();
  });
  it('renders default branches', () => {
    renderPage();
    expect(screen.getAllByText(/Why|How|When/).length).toBeGreaterThan(0);
  });
  it('adds a new branch from the input', () => {
    renderPage();
    fireEvent.change(screen.getByTestId('mm-branch-input'), { target: { value: 'Where' } });
    fireEvent.click(screen.getByTestId('mm-add-branch'));
    expect(screen.getAllByText(/Where/).length).toBeGreaterThan(0);
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).mind_map_basic as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'root_label', 'add_branch', 'canvas_heading']) {
      expect(block).toHaveProperty(k);
    }
  });
});
