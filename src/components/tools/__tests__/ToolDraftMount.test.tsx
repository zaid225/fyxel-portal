// Tests for ToolDraftMount (PRD-08 drafts wiring — dispatcher slice).
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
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

// Mutable auth state so individual tests can flip signed-in/out.
const authState = { isSignedIn: true };
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: authState.isSignedIn, isLoaded: true, getToken: async () => 'tok' }),
}));

// Capture save calls + control the restore query without hitting the network.
const mockSaveMutateAsync = vi.fn(async (input: { draftId?: string | null }) => ({
  id: input.draftId ?? 'draft-created-1',
  title: 'Case Converter',
  input_inline: { text: 'hello' },
}));
const detailState: { data: unknown; isError: boolean } = { data: undefined, isError: false };
vi.mock('@/hooks/useDrafts', () => ({
  useSaveDraft: () => ({ mutateAsync: mockSaveMutateAsync, isPending: false }),
  useDraftDetail: () => ({ data: detailState.data, isError: detailState.isError }),
}));

const toastSpies = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: toastSpies }));

import { ToolDraftMount, RESTORE_LISTENER_GRACE_MS } from '../ToolDraftMount';
import { recordToolRun, __resetToolRunRegistry } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';
import toolsEn from '../../../../public/locales/en-US/tools.json';

const FULL_SLUG = '/tools/text/case-converter';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

/** Stand-in for a runner shell: registers a restore listener like the shells do. */
function RestoreListener({ onRestore }: { onRestore: (input: Record<string, unknown>) => void }) {
  useToolRestore(FULL_SLUG, onRestore);
  return null;
}

function renderWithProviders(node: React.ReactNode, initialEntry = FULL_SLUG) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={makeI18n()}>
        <MemoryRouter initialEntries={[initialEntry]}>{node}</MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

const mountProps = {
  toolSlug: 'case-converter',
  toolFullSlug: FULL_SLUG,
  toolName: 'Case Converter',
};

beforeEach(() => {
  __resetToolRunRegistry();
  mockSaveMutateAsync.mockClear();
  toastSpies.success.mockClear();
  toastSpies.error.mockClear();
  toastSpies.info.mockClear();
  authState.isSignedIn = true;
  detailState.data = undefined;
  detailState.isError = false;
});

describe('ToolDraftMount save button visibility', () => {
  it('renders nothing until the tool records a run', () => {
    renderWithProviders(<ToolDraftMount {...mountProps} />);
    expect(screen.queryByTestId('tool-draft-mount')).not.toBeInTheDocument();
  });

  it('appears reactively once a run is recorded', async () => {
    renderWithProviders(<ToolDraftMount {...mountProps} />);
    recordToolRun(FULL_SLUG, { inputSnapshot: { text: 'hello' }, outputSnapshot: { text: 'HELLO' } });
    await waitFor(() => expect(screen.getByTestId('tool-draft-save-button')).toBeInTheDocument());
    expect(screen.getByTestId('tool-draft-save-button').textContent).toMatch(/Save draft/);
  });
});

describe('ToolDraftMount save', () => {
  it('creates a draft from the sanitized last-run snapshot', async () => {
    const user = userEvent.setup();
    recordToolRun(FULL_SLUG, { inputSnapshot: { text: 'hello' }, outputSnapshot: { text: 'HELLO' } });
    renderWithProviders(<ToolDraftMount {...mountProps} />);
    await user.click(screen.getByTestId('tool-draft-save-button'));
    await waitFor(() => expect(mockSaveMutateAsync).toHaveBeenCalledTimes(1));
    expect(mockSaveMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        draftId: null,
        tool_slug: 'case-converter',
        title: 'Case Converter',
        input_inline: { text: 'hello' },
        output_inline: { text: 'HELLO' },
        metadata: { tool_full_slug: FULL_SLUG },
      }),
    );
    expect(toastSpies.success).toHaveBeenCalled();
  });

  it('updates the same draft on a second save (create-then-PATCH)', async () => {
    const user = userEvent.setup();
    recordToolRun(FULL_SLUG, { inputSnapshot: { text: 'hello' } });
    renderWithProviders(<ToolDraftMount {...mountProps} />);
    await user.click(screen.getByTestId('tool-draft-save-button'));
    await waitFor(() => expect(mockSaveMutateAsync).toHaveBeenCalledTimes(1));
    await user.click(screen.getByTestId('tool-draft-save-button'));
    await waitFor(() => expect(mockSaveMutateAsync).toHaveBeenCalledTimes(2));
    expect(mockSaveMutateAsync.mock.calls[0][0].draftId).toBeNull();
    expect(mockSaveMutateAsync.mock.calls[1][0].draftId).toBe('draft-created-1');
  });

  it('prompts sign-in (and never calls the API) when signed out', async () => {
    const user = userEvent.setup();
    authState.isSignedIn = false;
    recordToolRun(FULL_SLUG, { inputSnapshot: { text: 'hello' } });
    renderWithProviders(<ToolDraftMount {...mountProps} />);
    await user.click(screen.getByTestId('tool-draft-save-button'));
    expect(mockSaveMutateAsync).not.toHaveBeenCalled();
    expect(toastSpies.error).toHaveBeenCalled();
  });
});

describe('ToolDraftMount ?draftId= restore', () => {
  it('broadcasts the draft input to a listening shell, once, and seeds the save target', async () => {
    const onRestore = vi.fn();
    detailState.data = {
      id: 'draft-77',
      input_inline: { text: 'from draft' },
      output_inline: null,
    };
    renderWithProviders(
      <>
        <RestoreListener onRestore={onRestore} />
        <ToolDraftMount {...mountProps} />
      </>,
      `${FULL_SLUG}?draftId=draft-77`,
    );
    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(1));
    expect(onRestore).toHaveBeenCalledWith({ text: 'from draft' });
    expect(toastSpies.success).toHaveBeenCalled();
    // Subsequent save PATCHes the restored draft rather than creating a copy.
    recordToolRun(FULL_SLUG, { inputSnapshot: { text: 'tweaked' } });
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByTestId('tool-draft-save-button')).toBeInTheDocument());
    await user.click(screen.getByTestId('tool-draft-save-button'));
    await waitFor(() => expect(mockSaveMutateAsync).toHaveBeenCalledTimes(1));
    expect(mockSaveMutateAsync.mock.calls[0][0].draftId).toBe('draft-77');
  });

  it('waits for the shell listener before broadcasting (no silent no-op)', async () => {
    const onRestore = vi.fn();
    detailState.data = { id: 'draft-88', input_inline: { text: 'late shell' }, output_inline: null };
    // Mount WITHOUT a listener first — the restore must hold.
    const { rerender } = renderWithProviders(
      <ToolDraftMount {...mountProps} />,
      `${FULL_SLUG}?draftId=draft-88`,
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(onRestore).not.toHaveBeenCalled();
    // Shell mounts late (lazy chunk) → restore fires now.
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nextProvider i18n={makeI18n()}>
          <MemoryRouter initialEntries={[`${FULL_SLUG}?draftId=draft-88`]}>
            <RestoreListener onRestore={onRestore} />
            <ToolDraftMount {...mountProps} />
          </MemoryRouter>
        </I18nextProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(onRestore).toHaveBeenCalledTimes(1));
    expect(onRestore).toHaveBeenCalledWith({ text: 'late shell' });
  });

  it('surfaces an error toast when the draft fails to load', async () => {
    detailState.isError = true;
    renderWithProviders(<ToolDraftMount {...mountProps} />, `${FULL_SLUG}?draftId=nope`);
    await waitFor(() => expect(toastSpies.error).toHaveBeenCalledTimes(1));
  });

  it('informs the user when the draft has no restorable input', async () => {
    const onRestore = vi.fn();
    detailState.data = { id: 'draft-99', input_inline: null, output_inline: { text: 'x' } };
    renderWithProviders(
      <>
        <RestoreListener onRestore={onRestore} />
        <ToolDraftMount {...mountProps} />
      </>,
      `${FULL_SLUG}?draftId=draft-99`,
    );
    await waitFor(() => expect(toastSpies.info).toHaveBeenCalledTimes(1));
    expect(onRestore).not.toHaveBeenCalled();
  });

  it('does not claim success when the input is only omitted descriptors', async () => {
    const onRestore = vi.fn();
    detailState.data = {
      id: 'draft-66',
      input_inline: { image: { note: 'omitted', reason: 'binary', approxBytes: 12345 } },
      output_inline: null,
    };
    renderWithProviders(
      <>
        <RestoreListener onRestore={onRestore} />
        <ToolDraftMount {...mountProps} />
      </>,
      `${FULL_SLUG}?draftId=draft-66`,
    );
    await waitFor(() => expect(toastSpies.info).toHaveBeenCalledTimes(1));
    expect(onRestore).not.toHaveBeenCalled();
    expect(toastSpies.success).not.toHaveBeenCalled();
  });

  it('gives feedback after the grace window when no shell ever listens', async () => {
    vi.useFakeTimers();
    try {
      detailState.data = { id: 'draft-55', input_inline: { text: 'orphan' }, output_inline: null };
      renderWithProviders(<ToolDraftMount {...mountProps} />, `${FULL_SLUG}?draftId=draft-55`);
      // Draft loaded, no listener: timer armed, no feedback yet.
      expect(toastSpies.info).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(RESTORE_LISTENER_GRACE_MS);
      });
      expect(toastSpies.info).toHaveBeenCalledTimes(1);
      expect(toastSpies.success).not.toHaveBeenCalled();
      expect(toastSpies.error).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('locale namespace contract', () => {
  it('exposes every drafts.* key the mount consumes', () => {
    const drafts = (toolsEn as Record<string, unknown>).drafts as Record<string, unknown>;
    expect(drafts).toBeDefined();
    for (const k of [
      'save_button', 'saved_toast', 'updated_toast', 'view_link', 'sign_in_required',
      'nothing_to_save', 'restored_toast', 'restore_failed', 'restore_empty',
      'restore_unavailable', 'past_due',
    ]) {
      expect(drafts).toHaveProperty(k);
    }
  });
});
