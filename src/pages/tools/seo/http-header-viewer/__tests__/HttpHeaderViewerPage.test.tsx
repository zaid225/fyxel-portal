// Tests for seo.http_header_viewer: registration/locale smoke +
// schema-driven URL validation (Task C-FE-seo) + structured output
// rendering (status badge + headers table).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Mock the backend proxy runner — no network in unit tests.
const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import HttpHeaderViewerPage from '@/pages/tools/seo/http-header-viewer/HttpHeaderViewerPage';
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
const TOOL: PublicTool = { id: 'seo.http_header_viewer', slug: 'http-header-viewer', category_id: 'c', name: 'Http Header Viewer', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/http-header-viewer']}>
        <HttpHeaderViewerPage category={CAT} tool={TOOL} />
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

describe('HttpHeaderViewerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['seo.http_header_viewer']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).http_header_viewer as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('HttpHeaderViewerPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('hhv-run')).toBeDisabled();
    expect(screen.queryByTestId('hhv-url-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for a non-http(s) URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hhv-url');
    await user.type(input, 'javascript:alert(1)');
    await waitFor(() => {
      expect(screen.getByTestId('hhv-url-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('hhv-run')).toBeDisabled();
  });

  it('clears the error and enables Run for a valid URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hhv-url');
    await user.type(input, 'example.com');
    await waitFor(() => {
      expect(screen.getByTestId('hhv-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('hhv-url-error')).not.toBeInTheDocument();
  });
});

describe('HttpHeaderViewerPage — structured output', () => {
  it('submits the https-normalized URL and renders a status badge + headers table', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        url: 'https://example.com',
        final_url: 'https://example.com/',
        status: 200,
        status_text: 'OK',
        headers: { 'content-type': 'text/html', 'cache-control': 'no-cache' },
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hhv-url');
    // Schemeless input — the submitted value must be https-normalized.
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('hhv-run')).toBeEnabled());
    await user.click(screen.getByTestId('hhv-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://example.com' },
      }));
    });
    expect(await screen.findByTestId('hhv-status')).toHaveTextContent('200 OK');
    expect(screen.getByTestId('hhv-final-url')).toHaveTextContent('https://example.com/');
    const table = screen.getByTestId('hhv-headers');
    expect(table).toHaveTextContent('content-type');
    expect(table).toHaveTextContent('text/html');
    expect(table).toHaveTextContent('cache-control');
    expect(table).toHaveTextContent('no-cache');
  });
});
