// Tests for seo.keyword_research: registration/locale smoke + schema-driven
// seed validation (Task C-FE-seo) + structured output rendering (keyword
// table with source chips + count + note).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import KeywordResearchPage from '@/pages/tools/seo/keyword-research/KeywordResearchPage';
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
const TOOL: PublicTool = { id: 'seo.keyword_research', slug: 'keyword-research', category_id: 'c', name: 'Keyword Research', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/keyword-research']}>
        <KeywordResearchPage category={CAT} tool={TOOL} />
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

describe('KeywordResearchPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['seo.keyword_research']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).keyword_research as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('KeywordResearchPage — validation', () => {
  it('disables Run on an empty seed', async () => {
    renderPage();
    expect(await screen.findByTestId('keyword_research-run')).toBeDisabled();
  });

  it('disables Run and shows an inline error for a seed over 80 chars', async () => {
    renderPage();
    const input = await screen.findByTestId('keyword_research-in');
    fireEvent.change(input, { target: { value: 'a'.repeat(81) } });
    await waitFor(() => {
      expect(screen.getByTestId('keyword_research-input-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('keyword_research-run')).toBeDisabled();
  });

  // BE seedInputSchema (seo.ts) rejects a seed under 2 chars — Task F fix 2a
  // aligns the FE floor so a 1-char seed never round-trips into a guaranteed
  // VALIDATION_FAILED.
  it('disables Run and shows an inline error for a 1-char seed (below the min)', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('keyword_research-in');
    await user.type(input, 'a');
    await waitFor(() => {
      expect(screen.getByTestId('keyword_research-input-error')).toHaveTextContent('at least 2');
    });
    expect(screen.getByTestId('keyword_research-run')).toBeDisabled();
  });

  it('enables Run for a valid seed', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('keyword_research-in');
    await user.type(input, 'seo tools');
    await waitFor(() => expect(screen.getByTestId('keyword_research-run')).toBeEnabled());
  });
});

describe('KeywordResearchPage — structured output', () => {
  it('renders the count summary, a keyword table with source chips, and the note', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        seed: 'seo tools',
        keywords: [
          { keyword: 'seo tools free', source: 'both' },
          { keyword: 'best seo tools', source: 'google' },
          { keyword: 'seo tools for beginners', source: 'duckduckgo' },
        ],
        count: 3,
        note: 'Autocomplete-based keyword ideas — no search-volume or competition data.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('keyword_research-in');
    await user.type(input, 'seo tools');
    await waitFor(() => expect(screen.getByTestId('keyword_research-run')).toBeEnabled());
    await user.click(screen.getByTestId('keyword_research-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { seed: 'seo tools' },
      }));
    });
    expect(await screen.findByTestId('keyword_research-summary')).toHaveTextContent('3');
    const table = screen.getByTestId('keyword_research-table');
    expect(table).toHaveTextContent('seo tools free');
    expect(table).toHaveTextContent('best seo tools');
    expect(table).toHaveTextContent('seo tools for beginners');
    expect(table).toHaveTextContent('Both');
    expect(table).toHaveTextContent('Google');
    expect(table).toHaveTextContent('DuckDuckGo');
    expect(screen.getByTestId('keyword_research-note')).toHaveTextContent('no search-volume');
  });
});
