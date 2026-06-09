// Tests for ToolShareMount (SHARING-01 dispatcher slice).
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

// Capture the payload the component sends to useCreateShare without hitting
// the network. The mutation resolves with a fixed short_code.
const mockMutateAsync = vi.fn(async () => ({ short_code: 'abc123' }));
vi.mock('@/hooks/useShare', () => ({
  useCreateShare: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));

import { ToolShareMount } from '../ToolShareMount';
import sharingEn from '../../../../public/locales/en-US/sharing.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['sharing'], defaultNS: 'sharing',
    resources: { 'en-US': { sharing: sharingEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

function renderWithProviders(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={makeI18n()}>
        <MemoryRouter>{node}</MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockMutateAsync.mockClear();
});

describe('ToolShareMount snapshot capture', () => {
  it('sends the captured snapshot when a provider returns one', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ToolShareMount
        toolId="tool_123"
        toolSlug="case-converter"
        toolName="Case Converter"
        getShareSnapshot={() => ({
          title: 'My conversion',
          summary: 'UPPERCASE result',
          inputSnapshot: { text: 'hello' },
          outputSnapshot: { text: 'HELLO' },
        })}
      />,
    );
    await user.click(screen.getByTestId('tool-share-button'));
    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1));
    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        tool_slug: 'case-converter',
        title: 'My conversion',
        summary: 'UPPERCASE result',
        input_snapshot: { text: 'hello' },
        output_snapshot: { text: 'HELLO' },
        privacy_mode: 'link-unlisted',
      }),
    );
  });

  it('falls back to a title-only share when no provider is wired', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ToolShareMount toolId="tool_123" toolSlug="case-converter" toolName="Case Converter" />,
    );
    await user.click(screen.getByTestId('tool-share-button'));
    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1));
    const payload = mockMutateAsync.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.title).toBe('Case Converter');
    expect(payload.input_snapshot).toBeUndefined();
    expect(payload.output_snapshot).toBeUndefined();
  });

  it('falls back to title-only when the provider returns null', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ToolShareMount
        toolId="tool_123"
        toolSlug="case-converter"
        toolName="Case Converter"
        getShareSnapshot={() => null}
      />,
    );
    await user.click(screen.getByTestId('tool-share-button'));
    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1));
    const payload = mockMutateAsync.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.input_snapshot).toBeUndefined();
    expect(payload.output_snapshot).toBeUndefined();
  });

  it('trims an oversized snapshot below the cap before sending', async () => {
    const user = userEvent.setup();
    const fields: Record<string, string> = {};
    for (let i = 0; i < 50_000; i++) fields[`k${i}`] = 'value';
    renderWithProviders(
      <ToolShareMount
        toolId="tool_123"
        toolSlug="case-converter"
        toolName="Case Converter"
        getShareSnapshot={() => ({ inputSnapshot: { keep: 'me' }, outputSnapshot: fields })}
      />,
    );
    await user.click(screen.getByTestId('tool-share-button'));
    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1));
    const payload = mockMutateAsync.mock.calls[0][0] as Record<string, unknown>;
    // The huge output is dropped; the small input survives.
    expect(payload.input_snapshot).toEqual({ keep: 'me' });
    expect(payload.output_snapshot).toBeUndefined();
    const combined = new TextEncoder().encode(
      JSON.stringify(payload.input_snapshot ?? null) + JSON.stringify(payload.output_snapshot ?? null),
    ).length;
    expect(combined).toBeLessThan(32 * 1024);
  });
});

describe('ToolShareMount', () => {
  it('renders the mount and the Share button in idle state', () => {
    renderWithProviders(<ToolShareMount toolId="tool_123" toolSlug="case-converter" toolName="Case Converter" />);
    expect(screen.getByTestId('tool-share-mount')).toBeInTheDocument();
    expect(screen.getByTestId('tool-share-button')).toBeInTheDocument();
  });

  it('shows the i18n label "Share this tool"', () => {
    renderWithProviders(<ToolShareMount toolId="tool_123" toolSlug="case-converter" toolName="Case Converter" />);
    expect(screen.getByTestId('tool-share-button').textContent).toMatch(/Share this tool/);
  });

  it('exposes the locale namespace contract (button_label + viewer.*)', () => {
    expect((sharingEn as Record<string, unknown>).button_label).toBeDefined();
    const viewer = (sharingEn as Record<string, unknown>).viewer as Record<string, unknown>;
    expect(viewer).toBeDefined();
    for (const k of ['shared_result_chip', 'open_tool', 'browse_tools', 'inputs_heading', 'outputs_heading', 'revoked_title', 'notfound_title', 'error_title']) {
      expect(viewer).toHaveProperty(k);
    }
  });
});
