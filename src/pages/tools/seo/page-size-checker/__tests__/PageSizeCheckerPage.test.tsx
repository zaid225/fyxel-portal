// Tests for seo.page_size_checker: registration/locale smoke +
// schema-driven URL validation (Task C-FE-seo) + structured output
// rendering (KB stats + breakdown table + truncated note).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import PageSizeCheckerPage from '@/pages/tools/seo/page-size-checker/PageSizeCheckerPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'seo', name: 'seo', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'seo.page_size_checker', slug: 'page-size-checker', category_id: 'c', name: 'Size Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/page-size-checker']}>
        <PageSizeCheckerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});
beforeEach(() => { mockRun.mockReset(); });

describe('PageSizeCheckerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['seo.page_size_checker']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).page_size_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('PageSizeCheckerPage — validation', () => {
  it('disables Run for a too-long URL and shows an inline error', async () => {
    renderPage();
    const input = await screen.findByTestId('psc-url');
    const longUrl = `https://example.com/${'a'.repeat(2100)}`;
    fireEvent.change(input, { target: { value: longUrl } });
    await waitFor(() => {
      expect(screen.getByTestId('psc-url-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('psc-run')).toBeDisabled();
  });

  it('enables Run for a valid URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('psc-url');
    await user.type(input, 'https://example.com');
    await waitFor(() => expect(screen.getByTestId('psc-run')).toBeEnabled());
  });
});

describe('PageSizeCheckerPage — structured output', () => {
  it('renders KB stats, a breakdown table with counts (not KB), and the truncated note', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        url: 'https://example.com',
        total_bytes: 204800,
        html_bytes: 40960,
        breakdown: { scripts: 3, stylesheets: 2, images: 5, iframes: 0, media: 1 },
        request_count: 11,
        truncated: true,
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('psc-url');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('psc-run')).toBeEnabled());
    await user.click(screen.getByTestId('psc-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://example.com' },
      }));
    });
    expect(await screen.findByTestId('psc-total')).toHaveTextContent('200.0 KB');
    expect(screen.getByTestId('psc-html')).toHaveTextContent('40.0 KB');
    expect(screen.getByTestId('psc-requests')).toHaveTextContent('11');
    const table = screen.getByTestId('psc-breakdown');
    // Counts render as plain numbers, NOT byte-formatted (regression guard —
    // the pre-upgrade page ran breakdown values through the KB formatter).
    expect(table).toHaveTextContent('Scripts');
    expect(table).toHaveTextContent('3');
    expect(table).not.toHaveTextContent('3 B');
    expect(screen.getByTestId('psc-truncated')).toBeInTheDocument();
  });
});
