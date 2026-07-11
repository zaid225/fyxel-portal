// Tests for india.hsn_code_search: registration/locale smoke +
// schema-driven query validation (Task C-FE-net-india) + structured output
// rendering (results table with code/description/gst_rate% + count; empty
// results render a friendly "no matches" message, not an error).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import HsnCodeSearchPage from '@/pages/tools/india/hsn-code-search/HsnCodeSearchPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'india', name: 'india', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'india.hsn_code_search', slug: 'hsn-code-search', category_id: 'c', name: 'Hsn Code Search', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/india/hsn-code-search']}>
        <HsnCodeSearchPage category={CAT} tool={TOOL} />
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

describe('HsnCodeSearchPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['india.hsn_code_search']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).hsn_code_search as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('HsnCodeSearchPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('hsn_code_search-run')).toBeDisabled();
    expect(screen.queryByTestId('hsn_code_search-input-error')).not.toBeInTheDocument();
  });

  it('enables Run once a query is entered', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hsn_code_search-in');
    await user.type(input, 'laptop');
    await waitFor(() => {
      expect(screen.getByTestId('hsn_code_search-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('hsn_code_search-input-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled past the 100-char cap', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hsn_code_search-in');
    await user.type(input, 'a'.repeat(101));
    await waitFor(() => {
      expect(screen.getByTestId('hsn_code_search-input-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('hsn_code_search-run')).toBeDisabled();
  });
});

describe('HsnCodeSearchPage — structured output', () => {
  it('renders the results table with code/description/gst_rate% and the count', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        query: 'laptop',
        results: [
          { code: '8471', description: 'Automatic data processing machines and units thereof', gst_rate: 18 },
          { code: '8473', description: 'Parts and accessories for machines of heading 8471' },
        ],
        count: 2,
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hsn_code_search-in');
    await user.type(input, 'laptop');
    await waitFor(() => expect(screen.getByTestId('hsn_code_search-run')).toBeEnabled());
    await user.click(screen.getByTestId('hsn_code_search-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { query: 'laptop' },
      }));
    });
    const table = await screen.findByTestId('hsn_code_search-table');
    expect(table).toHaveTextContent('8471');
    expect(table).toHaveTextContent('18%');
    expect(table).toHaveTextContent('8473');
    // gst_rate omitted (undefined, not 0) renders a placeholder, not "undefined%".
    expect(table).not.toHaveTextContent('undefined');
    expect(screen.getByTestId('hsn_code_search-count')).toHaveTextContent('2');
  });

  it('renders a friendly "no matches" message (not an error) for an empty result set', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: { query: 'zzzznomatch', results: [], count: 0 },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hsn_code_search-in');
    await user.type(input, 'zzzznomatch');
    await waitFor(() => expect(screen.getByTestId('hsn_code_search-run')).toBeEnabled());
    await user.click(screen.getByTestId('hsn_code_search-run'));

    expect(await screen.findByTestId('hsn_code_search-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('hsn_code_search-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hsn_code_search-table')).not.toBeInTheDocument();
  });

  it('renders 0% for a code whose gst_rate is exactly zero (not a falsy placeholder)', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: { query: 'rice', results: [{ code: '1006', description: 'Rice', gst_rate: 0 }], count: 1 },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hsn_code_search-in');
    await user.type(input, 'rice');
    await waitFor(() => expect(screen.getByTestId('hsn_code_search-run')).toBeEnabled());
    await user.click(screen.getByTestId('hsn_code_search-run'));

    const table = await screen.findByTestId('hsn_code_search-table');
    expect(table).toHaveTextContent('0%');
  });
});
