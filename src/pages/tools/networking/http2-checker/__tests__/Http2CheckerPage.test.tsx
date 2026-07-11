// Tests for networking.http2_checker: registration/locale smoke +
// schema-driven URL validation (Task C-FE-net-india) + structured output
// rendering (verdict badge + evidence table + the "inferred, not a direct
// probe" note).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import Http2CheckerPage from '@/pages/tools/networking/http2-checker/Http2CheckerPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'networking', name: 'networking', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'networking.http2_checker', slug: 'http2-checker', category_id: 'c', name: 'Http2 Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/networking/http2-checker']}>
        <Http2CheckerPage category={CAT} tool={TOOL} />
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

describe('Http2CheckerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['networking.http2_checker']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).http2_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('Http2CheckerPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('http2_checker-run')).toBeDisabled();
    expect(screen.queryByTestId('http2_checker-in-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for a non-http(s) URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('http2_checker-in');
    await user.type(input, 'javascript:alert(1)');
    await waitFor(() => {
      expect(screen.getByTestId('http2_checker-in-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('http2_checker-run')).toBeDisabled();
  });

  it('clears the error and enables Run for a valid URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('http2_checker-in');
    await user.type(input, 'example.com');
    await waitFor(() => {
      expect(screen.getByTestId('http2_checker-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('http2_checker-in-error')).not.toBeInTheDocument();
  });
});

describe('Http2CheckerPage — structured output', () => {
  it('submits the https-normalized URL and renders the verdict, evidence table, and note', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        url: 'https://example.com',
        verdict: 'likely',
        alt_svc: 'h2=":443"',
        evidence: [
          { signal: 'alt-svc', value: 'h2=":443"', meaning: 'Server advertises HTTP/2 or HTTP/3 support via the Alt-Svc header' },
          { signal: 'https', value: 'yes', meaning: 'HTTP/2 requires HTTPS in virtually every real-world deployment' },
        ],
        note: "Workers' fetch() cannot expose the negotiated ALPN protocol — this verdict is inferred from response headers, not a direct HTTP/2 measurement.",
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('http2_checker-in');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('http2_checker-run')).toBeEnabled());
    await user.click(screen.getByTestId('http2_checker-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://example.com' },
      }));
    });
    expect(await screen.findByTestId('http2_checker-verdict')).toHaveTextContent('Likely');
    const table = screen.getByTestId('http2_checker-evidence');
    expect(table).toHaveTextContent('alt-svc');
    expect(table).toHaveTextContent('h2=":443"');
    expect(screen.getByTestId('http2_checker-note')).toHaveTextContent('not a direct HTTP/2 measurement');
  });

  it('renders the unknown verdict when no strong signal is present', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        url: 'https://example.com',
        verdict: 'unknown',
        alt_svc: null,
        evidence: [{ signal: 'https', value: 'yes', meaning: 'HTTP/2 requires HTTPS in virtually every real-world deployment' }],
        note: 'inferred, not a direct probe',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('http2_checker-in');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('http2_checker-run')).toBeEnabled());
    await user.click(screen.getByTestId('http2_checker-run'));

    expect(await screen.findByTestId('http2_checker-verdict')).toHaveTextContent('Inconclusive');
  });
});
