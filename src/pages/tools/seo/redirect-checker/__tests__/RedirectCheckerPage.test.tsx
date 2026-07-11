// Tests for seo.redirect_checker: registration/locale smoke +
// schema-driven URL validation (Task C-FE-seo) + structured output
// rendering (ordered hop list + truncated note).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import RedirectCheckerPage from '@/pages/tools/seo/redirect-checker/RedirectCheckerPage';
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
const TOOL: PublicTool = { id: 'seo.redirect_checker', slug: 'redirect-checker', category_id: 'c', name: 'Redirect Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/redirect-checker']}>
        <RedirectCheckerPage category={CAT} tool={TOOL} />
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

describe('RedirectCheckerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['seo.redirect_checker']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).redirect_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('RedirectCheckerPage — validation', () => {
  it('disables Run for an invalid URL and shows an inline error', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('rc-url');
    await user.type(input, 'not a url with spaces');
    await waitFor(() => {
      expect(screen.getByTestId('rc-url-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('rc-run')).toBeDisabled();
  });

  it('enables Run for a schemeless URL (normalized on submit)', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('rc-url');
    await user.type(input, 'example.com/start');
    await waitFor(() => expect(screen.getByTestId('rc-run')).toBeEnabled());
  });
});

describe('RedirectCheckerPage — structured output', () => {
  it('renders an ordered hop list and the truncated note when set', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        hops: [
          { url: 'https://example.com/start', status: 301, location: 'https://example.com/mid' },
          { url: 'https://example.com/mid', status: 200 },
        ],
        final_url: 'https://example.com/mid',
        hop_count: 2,
        truncated: true,
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('rc-url');
    await user.type(input, 'example.com/start');
    await waitFor(() => expect(screen.getByTestId('rc-run')).toBeEnabled());
    await user.click(screen.getByTestId('rc-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://example.com/start' },
      }));
    });
    const chain = await screen.findByTestId('rc-chain');
    expect(chain).toHaveTextContent('301');
    expect(chain).toHaveTextContent('200');
    expect(screen.getByTestId('rc-hop-index-0')).toHaveTextContent('1');
    expect(screen.getByTestId('rc-hop-index-1')).toHaveTextContent('2');
    expect(screen.getByTestId('rc-truncated')).toBeInTheDocument();
    expect(screen.getByTestId('rc-final')).toHaveTextContent('https://example.com/mid');
  });

  it('does not render the truncated note when unset', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        hops: [{ url: 'https://example.com', status: 200 }],
        final_url: 'https://example.com',
        hop_count: 1,
        truncated: false,
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('rc-url');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('rc-run')).toBeEnabled());
    await user.click(screen.getByTestId('rc-run'));

    await screen.findByTestId('rc-chain');
    expect(screen.queryByTestId('rc-truncated')).not.toBeInTheDocument();
  });
});
