// Smoke tests for student.handwriting_ocr.
// Tesseract.js is heavy (~5MB WASM) — never actually invoked under jsdom
// since the test doesn't click the Run button.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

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

import HandwritingOcrPage from '@/pages/tools/student/handwriting-ocr/HandwritingOcrPage';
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
const TOOL: PublicTool = { id: 'student.handwriting_ocr', slug: 'handwriting-ocr', category_id: 'cat_student', name: 'Handwriting to Text (OCR)', description_md: '', input_type: 'file', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/handwriting-ocr']}>
        <HandwritingOcrPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('HandwritingOcrPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.handwriting_ocr']).toBeDefined();
  });
  it('renders the heading (now image OR PDF)', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Handwriting to Text/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the file input accepting images AND PDFs', () => {
    renderPage();
    const input = screen.getByTestId('ho-file') as HTMLInputElement;
    expect(input).toBeInTheDocument();
    // Accept attribute now allows images + pdf
    expect(input.getAttribute('accept')).toMatch(/image\/\*/);
    expect(input.getAttribute('accept')).toMatch(/pdf/);
  });
  it('renders the empty state (updated v2 copy)', () => {
    renderPage();
    expect(screen.getByTestId('ho-empty')).toBeInTheDocument();
    // Empty-state copy now mentions both file kinds.
    expect(screen.getByTestId('ho-empty').textContent).toMatch(/image or PDF/i);
  });
  it('does not show kind badge until a file is picked', () => {
    renderPage();
    expect(screen.queryByTestId('ho-kind')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ho-pdf-canvas')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ho-preview')).not.toBeInTheDocument();
  });
  it('locale parity — original + new PDF keys', () => {
    const block = (toolsEn as Record<string, unknown>).handwriting_ocr as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'file_label', 'lang_label', 'run',
      // New PDF-related keys
      'kind_image', 'kind_pdf', 'preview_heading_pdf', 'pdf_page_chip',
      'pdf_page_progress', 'pdf_page_marker', 'err_unsupported',
      'err_no_file', 'err_pdf_read', 'ok_pdf', 'empty_v2', 'notice_v2',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
