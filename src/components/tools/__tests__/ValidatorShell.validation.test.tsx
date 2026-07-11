// ValidatorShell client-side empty-guard (Task B2/B3).
//
// Regression test for the missing empty-guard: the old shell had NO client-side
// validation, so an empty/whitespace-only value was submitted straight to the
// runner (a wasted run for nothing). After adding the shared RHF + zod
// empty-guard (trim → min(1)), the Run button is gated on `isValid`, so empty
// input keeps Run disabled and surfaces the inline 'required' error via
// ToolInputFooter — never a native dialog.
//
// IMPORTANT: the guard is empty-ONLY. A malformed-but-non-empty ID (wrong PAN
// format, etc.) still runs, because the wrong-format verdict is the tool's
// PRODUCT output — the runner returns a rich invalid-format panel.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import { ValidatorShell } from '../ValidatorShell';
import type { RunnerModule } from '@/lib/runners/types';
import { __resetToolRunRegistry } from '@/lib/sharing/share-snapshot';

// A mock runner captures what (if anything) was submitted. It always returns a
// valid verdict so a successful click resolves without network.
const runMock = vi.fn(async () => ({
  ok: true as const,
  outputs: { valid: true },
  durationMs: 3,
  outputByteSize: 16,
}));
const mockRunner: RunnerModule = { key: 'india-runner', categories: ['india'], run: runMock };

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  // No 'tools' resources — copy renders via defaultValue fallbacks; the test
  // locates elements by data-testid.
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: {} } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

function renderShell(defaultValue = '') {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <ValidatorShell
        toolId="india.pan_validator"
        toolFullSlug="/tools/india/pan-validator"
        runner={mockRunner}
        inputKey="pan"
        defaultValue={defaultValue}
        i18nNamespace="pan_validator"
        testidPrefix="pv"
        resultKeys={['input']}
      />
    </I18nextProvider>,
  );
}

beforeEach(() => {
  runMock.mockClear();
  __resetToolRunRegistry();
});

describe('ValidatorShell empty-guard', () => {
  it('disables Run when the input is empty', () => {
    renderShell('');
    expect(screen.getByTestId('pv-run')).toBeDisabled();
  });

  it('keeps Run disabled for whitespace-only input and shows the inline required error', async () => {
    const user = userEvent.setup();
    renderShell('');

    await user.type(screen.getByTestId('pv-input'), '   ');

    expect(screen.getByTestId('pv-run')).toBeDisabled();
    const error = await screen.findByTestId('pv-input-error');
    expect(error).toHaveAttribute('role', 'alert');
    expect(runMock).not.toHaveBeenCalled();
  });

  it('enables Run for a non-empty value and submits the trimmed value under inputKey', async () => {
    const user = userEvent.setup();
    renderShell('');

    await user.type(screen.getByTestId('pv-input'), '  ABCPK1234E  ');

    const runBtn = screen.getByTestId('pv-run');
    await waitFor(() => expect(runBtn).toBeEnabled());
    await user.click(runBtn);

    await waitFor(() => expect(runMock).toHaveBeenCalledTimes(1));
    // The trimmed value rides under the domain-specific inputKey ('pan'),
    // NOT the internal RHF field name ('value').
    expect(runMock.mock.calls[0][0]).toMatchObject({ inputs: { pan: 'ABCPK1234E' } });
  });

  it('runs a malformed-but-non-empty ID (wrong-format verdict is the runner\'s job, not the guard\'s)', async () => {
    const user = userEvent.setup();
    renderShell('INVALID');

    const runBtn = screen.getByTestId('pv-run');
    await waitFor(() => expect(runBtn).toBeEnabled());
    await user.click(runBtn);

    await waitFor(() => expect(runMock).toHaveBeenCalledTimes(1));
    expect(runMock.mock.calls[0][0]).toMatchObject({ inputs: { pan: 'INVALID' } });
  });
});
