// Tests for seo.lighthouse_lite: registration/locale smoke + schema-driven
// URL validation (Task C-FE-seo) + structured output rendering (score +
// checks grouped by category with pass/warn/fail chips + note).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import LighthouseLitePage from '@/pages/tools/seo/lighthouse-lite/LighthouseLitePage';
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
const TOOL: PublicTool = { id: 'seo.lighthouse_lite', slug: 'lighthouse-lite', category_id: 'c', name: 'Lighthouse Lite', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/lighthouse-lite']}>
        <LighthouseLitePage category={CAT} tool={TOOL} />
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

describe('LighthouseLitePage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['seo.lighthouse_lite']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).lighthouse_lite as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('LighthouseLitePage — validation', () => {
  it('disables Run for an invalid URL and shows an inline error', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('lighthouse_lite-in');
    await user.type(input, 'ftp://example.com');
    await waitFor(() => {
      expect(screen.getByTestId('lighthouse_lite-in-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('lighthouse_lite-run')).toBeDisabled();
  });
});

describe('LighthouseLitePage — structured output', () => {
  it('renders the score, checks grouped by category with status chips, and the note', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        url: 'https://example.com',
        score: 78,
        checks: [
          { id: 'title', category: 'seo', status: 'pass', detail: 'Title is 42 chars' },
          { id: 'lang_attr', category: 'accessibility', status: 'fail', detail: 'No lang attribute on <html>' },
          { id: 'cache_control', category: 'performance', status: 'warn', detail: 'No Cache-Control header' },
          { id: 'https', category: 'best_practices', status: 'pass', detail: 'Served over HTTPS' },
        ],
        note: 'Static heuristic audit based on HTML + response headers only — not Google Lighthouse.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('lighthouse_lite-in');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('lighthouse_lite-run')).toBeEnabled());
    await user.click(screen.getByTestId('lighthouse_lite-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://example.com' },
      }));
    });
    expect(await screen.findByTestId('lighthouse_lite-score')).toHaveTextContent('78');
    expect(screen.getByTestId('lighthouse_lite-checks-seo')).toHaveTextContent('title');
    expect(screen.getByTestId('lighthouse_lite-checks-accessibility')).toHaveTextContent('lang_attr');
    expect(screen.getByTestId('lighthouse_lite-checks-performance')).toHaveTextContent('cache_control');
    expect(screen.getByTestId('lighthouse_lite-checks-best_practices')).toHaveTextContent('https');
    expect(screen.getByTestId('lighthouse_lite-note')).toHaveTextContent('not Google Lighthouse');
  });

  it('omits a category section when it has no checks', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        url: 'https://example.com',
        score: 100,
        checks: [{ id: 'title', category: 'seo', status: 'pass', detail: 'ok' }],
        note: 'heuristic only',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('lighthouse_lite-in');
    await user.type(input, 'example.com');
    await waitFor(() => expect(screen.getByTestId('lighthouse_lite-run')).toBeEnabled());
    await user.click(screen.getByTestId('lighthouse_lite-run'));

    await screen.findByTestId('lighthouse_lite-checks-seo');
    expect(screen.queryByTestId('lighthouse_lite-checks-performance')).not.toBeInTheDocument();
  });
});
