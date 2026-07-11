// Tests for social_media.handle_availability_checker: registration/locale
// smoke + schema-driven handle validation (Task C-FE-media-social, strips a
// leading '@') + structured output rendering (per-platform status chips +
// confidence + profile links).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import HandleAvailabilityCheckerPage from '@/pages/tools/social-media/handle-availability-checker/HandleAvailabilityCheckerPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'social-media', name: 'social_media', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'social_media.handle_availability_checker', slug: 'handle-availability-checker', category_id: 'c', name: 'Handle Availability Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/social-media/handle-availability-checker']}>
        <HandleAvailabilityCheckerPage category={CAT} tool={TOOL} />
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

describe('HandleAvailabilityCheckerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['social_media.handle_availability_checker']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).handle_availability_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('HandleAvailabilityCheckerPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('hac-run')).toBeDisabled();
    expect(screen.queryByTestId('hac-handle-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for a malformed handle', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hac-handle');
    await user.type(input, 'not a valid handle!!');
    await waitFor(() => {
      expect(screen.getByTestId('hac-handle-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('hac-run')).toBeDisabled();
  });

  it('clears the error and enables Run for a valid handle', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hac-handle');
    await user.type(input, 'octocat');
    await waitFor(() => {
      expect(screen.getByTestId('hac-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('hac-handle-error')).not.toBeInTheDocument();
  });

  it('submits a leading "@" stripped by handleSchema', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: { handle: 'octocat', results: [] },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hac-handle');
    await user.type(input, '@octocat');
    await waitFor(() => expect(screen.getByTestId('hac-run')).toBeEnabled());
    await user.click(screen.getByTestId('hac-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { handle: 'octocat' },
      }));
    });
  });
});

describe('HandleAvailabilityCheckerPage — structured output', () => {
  it('renders per-platform status chips, confidence, and profile links', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        handle: 'octocat',
        results: [
          { id: 'github', name: 'GitHub', status: 'taken', profile_url: 'https://github.com/octocat', confidence: 'high' },
          { id: 'reddit', name: 'Reddit', status: 'available', profile_url: 'https://www.reddit.com/user/octocat', confidence: 'high' },
          { id: 'medium', name: 'Medium', status: 'unknown', profile_url: 'https://medium.com/@octocat' },
          { id: 'x', name: 'X (Twitter)', status: 'unknown', profile_url: 'https://x.com/octocat' },
        ],
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('hac-handle');
    await user.type(input, 'octocat');
    await waitFor(() => expect(screen.getByTestId('hac-run')).toBeEnabled());
    await user.click(screen.getByTestId('hac-run'));

    expect(await screen.findByTestId('hac-summary')).toHaveTextContent('1 of 4 platforms available');
    const githubRow = screen.getByTestId('hac-result-github');
    expect(githubRow).toHaveTextContent('Taken');
    expect(githubRow).toHaveTextContent('High confidence');
    const redditRow = screen.getByTestId('hac-result-reddit');
    expect(redditRow).toHaveTextContent('Available');
    const mediumRow = screen.getByTestId('hac-result-medium');
    expect(mediumRow).toHaveTextContent('Unknown');
    const link = within(githubRow).getByRole('link', { name: 'View profile' });
    expect(link).toHaveAttribute('href', 'https://github.com/octocat');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });
});
