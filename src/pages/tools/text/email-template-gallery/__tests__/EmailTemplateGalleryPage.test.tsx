// Smoke tests for text.email_template_gallery.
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

import EmailTemplateGalleryPage from '@/pages/tools/text/email-template-gallery/EmailTemplateGalleryPage';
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
const CAT: PublicCategory = { id: 'cat_text', slug: 'text', name: 'Text', icon: 'Type', description: '', sort_order: 10, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'text.email_template_gallery', slug: 'email-template-gallery', category_id: 'cat_text', name: 'Email Template Gallery', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 99, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/text/email-template-gallery']}>
        <EmailTemplateGalleryPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('EmailTemplateGalleryPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.email_template_gallery']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Email Template Gallery/i, level: 1 })).toBeInTheDocument();
  });
  it('renders template and format selectors', () => {
    renderPage();
    expect(screen.getByTestId('etg-template')).toBeInTheDocument();
    expect(screen.getByTestId('etg-format')).toBeInTheDocument();
  });
  it('renders the preview iframe by default', () => {
    renderPage();
    expect(screen.getByTestId('etg-preview')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).email_template_gallery as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'template_label', 'format_label', 'copy', 'download']) {
      expect(block).toHaveProperty(k);
    }
  });
});
