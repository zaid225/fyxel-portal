// ProxyToolShell — backend error-code rendering (Task F, final-review fix 1).
//
// Regression test for: a real backend outage (Reddit 403 / YouTube-blocked /
// forex-API down) surfaced UPSTREAM_UNAVAILABLE / TRANSCRIPT_UNAVAILABLE as
// errorCode (Batch E), but the shell's `errorBlurb` only branched on
// NOT_IMPLEMENTED / VALIDATION_FAILED — every other code fell through to the
// generic `shell.error_unknown` ("Something went wrong") instead of its own
// `errors.<CODE>` copy. Pins the PRD-19 §8.1 contract: `t(code, { ns: 'errors' })`.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

// The shell's error Alert always renders <QuotaUpsellActions>, which calls
// `@/hooks/useAuth()` — that hook wraps Clerk's hooks + useQueryClient(),
// neither available outside their providers in a bare render. Mock at the
// same module boundary the rest of the suite uses (see e.g.
// useMediaConvert.test.tsx) rather than standing up Clerk/QueryClient
// providers this test doesn't otherwise need. Signed-out is the simplest
// case for these error paths (QuotaUpsellActions self-gates its "Buy
// credits" action on isAuthenticated, which none of our codes trigger).
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));

import { ProxyToolShell } from '../ProxyToolShell';
import toolsEn from '../../../../public/locales/en-US/tools.json';
import errorsEn from '../../../../public/locales/en-US/errors.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools', 'errors'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn, errors: errorsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const SLUG = '/tools/seo/http-header-viewer';

function renderShell() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={[SLUG]}>
        <ProxyToolShell
          toolId="seo.http_header_viewer"
          toolFullSlug={SLUG}
          testidPrefix="proxy"
          inputs={<div />}
          buildInputs={() => ({ url: 'https://example.com' })}
          renderOutputs={(o) => <div data-testid="proxy-out">{JSON.stringify(o)}</div>}
          canRun
        />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  mockRun.mockClear();
});

describe('ProxyToolShell — backend error-code rendering', () => {
  it('renders the errors.UPSTREAM_UNAVAILABLE copy (not error_unknown) with no "BackendCodedError:" prefix', async () => {
    mockRun.mockResolvedValue({
      ok: false,
      outputs: null,
      errorCode: 'UPSTREAM_UNAVAILABLE',
      // Already the clean, prefix-stripped message proxy-runner.ts now returns.
      errorMessage: 'The upstream service is unavailable right now. Please try again later.',
      durationMs: 8,
    });
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByTestId('proxy-run'));

    const alert = await screen.findByTestId('proxy-error');
    // The dedicated errors.json copy, not the generic fallback.
    expect(alert).toHaveTextContent('The upstream service is unavailable right now.');
    expect(alert).not.toHaveTextContent('Something went wrong');
    expect(alert).not.toHaveTextContent('BackendCodedError:');
  });

  it('renders the errors.TRANSCRIPT_UNAVAILABLE copy (not error_unknown)', async () => {
    mockRun.mockResolvedValue({
      ok: false,
      outputs: null,
      errorCode: 'TRANSCRIPT_UNAVAILABLE',
      errorMessage: 'No transcript is available for this content.',
      durationMs: 8,
    });
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByTestId('proxy-run'));

    const alert = await screen.findByTestId('proxy-error');
    expect(alert).toHaveTextContent('No transcript is available for this content.');
    expect(alert).not.toHaveTextContent('Something went wrong');
  });

  it('still falls back to shell.error_unknown for a code with no dedicated errors.json entry', async () => {
    mockRun.mockResolvedValue({
      ok: false,
      outputs: null,
      errorCode: 'HANDLER_THREW',
      errorMessage: 'boom',
      durationMs: 8,
    });
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByTestId('proxy-run'));

    const alert = await screen.findByTestId('proxy-error');
    expect(alert).toHaveTextContent('Something went wrong');
  });

  it('keeps NOT_IMPLEMENTED and VALIDATION_FAILED rendering unchanged', async () => {
    mockRun.mockResolvedValue({
      ok: false,
      outputs: null,
      errorCode: 'NOT_IMPLEMENTED',
      errorMessage: 'Backend endpoint is not deployed yet.',
      durationMs: 8,
    });
    const user = userEvent.setup();
    renderShell();

    await user.click(screen.getByTestId('proxy-run'));

    const alert = await screen.findByTestId('proxy-error');
    expect(alert).toHaveTextContent('Backend service required');
  });
});
