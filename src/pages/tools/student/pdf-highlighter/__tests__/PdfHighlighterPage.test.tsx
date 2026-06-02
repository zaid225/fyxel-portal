// Smoke tests for student.pdf_highlighter.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import PdfHighlighterPage from '@/pages/tools/student/pdf-highlighter/PdfHighlighterPage';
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
const TOOL: PublicTool = { id: 'student.pdf_highlighter', slug: 'pdf-highlighter', category_id: 'cat_student', name: 'PDF Highlighter & Annotator', description_md: '', input_type: 'file', output_type: 'file', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/pdf-highlighter']}>
        <PdfHighlighterPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('PdfHighlighterPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.pdf_highlighter']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /PDF Highlighter/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the file input', () => {
    renderPage();
    expect(screen.getByTestId('ph-file')).toBeInTheDocument();
  });
  it('renders the empty state until a PDF is picked', () => {
    renderPage();
    expect(screen.getByTestId('ph-empty')).toBeInTheDocument();
    // Tool-mode selector + tool-specific controls are gated on a loaded PDF.
    expect(screen.queryByTestId('ph-tool-selector')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ph-mode-highlight')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ph-mode-text')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ph-mode-signature')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ph-signature-pad')).not.toBeInTheDocument();
  });
  it('locale parity — original + new annotation keys', () => {
    const block = (toolsEn as Record<string, unknown>).pdf_highlighter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'file_label', 'export', 'empty',
      // New advanced-mode keys
      'mode_highlight', 'mode_text', 'mode_signature',
      'color_label', 'font_size_label',
      'signature_heading', 'signature_save', 'signature_clear',
      'signature_saved', 'signature_required', 'signature_empty',
      'signature_ready', 'signature_hint', 'stroke_label',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
