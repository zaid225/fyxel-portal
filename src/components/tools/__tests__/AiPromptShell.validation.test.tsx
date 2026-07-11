// AiPromptShell client-side input validation (Task B1).
//
// Regression test for the whitespace-only leak: the old shell gated Run on a
// truthy `!text` check, so a textarea containing only spaces/newlines counted
// as "has input" and Run fired an empty prompt at the backend. After the
// RHF + zod migration the Run button is gated on the schema's `isValid`
// (trim → min(1)), so whitespace-only input keeps Run disabled and surfaces
// the inline 'required' error via ToolInputFooter — no native dialogs.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Mock the AI runner so a successful Run resolves without network. `vi.hoisted`
// so the fn exists when the hoisted vi.mock factory runs.
const { mockRun } = vi.hoisted(() => ({
  mockRun: vi.fn(async () => ({
    ok: true as const,
    outputs: { text: 'humanized result', tokens_in: 3, tokens_out: 4 },
    errorCode: null,
    errorMessage: null,
    durationMs: 5,
  })),
}));
vi.mock('@/lib/runners/ai-runner', () => ({ aiRunner: { run: mockRun } }));

// usePlan reads /api/me via react-query — stub to a loaded Free plan so the
// soft-limit branch is deterministic.
vi.mock('@/hooks/usePlan', () => ({
  usePlan: () => ({ name: 'Free', planKey: 'free', isLoaded: true }),
}));

import { AiPromptShell } from '../AiPromptShell';
import { __resetToolRunRegistry } from '@/lib/sharing/share-snapshot';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  // No 'tools' resources on purpose — copy renders via the components'
  // defaultValue fallbacks; the test locates elements by data-testid.
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: {} } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const SLUG = '/tools/ai/text-summarizer';

function renderShell() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={[SLUG]}>
        <AiPromptShell
          toolId="ai.text_summarizer"
          toolFullSlug={SLUG}
          inputLabel="Text"
          testidPrefix="ap"
        />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  mockRun.mockClear();
  __resetToolRunRegistry();
});

describe('AiPromptShell input validation', () => {
  it('disables Run when the input is empty', () => {
    renderShell();
    expect(screen.getByTestId('ap-run')).toBeDisabled();
  });

  it('keeps Run disabled for whitespace-only input and shows the inline required error', async () => {
    const user = userEvent.setup();
    renderShell();

    await user.type(screen.getByTestId('ap-text'), '   \n  ');

    // The whitespace-only leak fix: Run stays disabled.
    expect(screen.getByTestId('ap-run')).toBeDisabled();
    // Error is surfaced INLINE (role=alert) — never a native dialog.
    const error = await screen.findByTestId('ap-input-error');
    expect(error).toHaveAttribute('role', 'alert');
    // No run was attempted.
    expect(mockRun).not.toHaveBeenCalled();
  });

  it('enables Run for real text and submits the trimmed value', async () => {
    const user = userEvent.setup();
    renderShell();

    await user.type(screen.getByTestId('ap-text'), '  hello world  ');

    const runBtn = screen.getByTestId('ap-run');
    await waitFor(() => expect(runBtn).toBeEnabled());
    // No error line once valid.
    expect(screen.queryByTestId('ap-input-error')).toBeNull();

    await user.click(runBtn);

    await waitFor(() => expect(mockRun).toHaveBeenCalledTimes(1));
    // Submitted value is schema-trimmed, not the raw padded string.
    expect(mockRun.mock.calls[0][0]).toMatchObject({
      toolId: 'ai.text_summarizer',
      inputs: { text: 'hello world' },
    });
  });

  it('exposes the live char counter under the preserved testid', async () => {
    const user = userEvent.setup();
    renderShell();
    // Footer counter keeps the `${prefix}-input-count` testid consumers rely on.
    expect(screen.getByTestId('ap-input-count')).toBeInTheDocument();
    await user.type(screen.getByTestId('ap-text'), 'abc');
    expect(screen.getByTestId('ap-input-count')).toHaveTextContent('3');
  });
});
