// ProxyToolShell share-snapshot capture (SHARING-01 follow-up).
//
// Regression test for: server-proxied (non-AI) tools shared with NO
// input/output because ProxyToolShell never called recordToolRun on success.
// Mirrors the recording contract the other runner shells already satisfy
// (DataTransformShell, ValidatorShell, …).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Mock the backend proxy runner — return a fixed success envelope, no network.
// `vi.hoisted` so the fn exists when the hoisted vi.mock factory runs.
const { mockRun } = vi.hoisted(() => ({
  mockRun: vi.fn(async () => ({
    ok: true as const,
    outputs: { status_code: 200, server: 'cloudflare' },
    errorCode: null,
    errorMessage: null,
    durationMs: 12,
  })),
}));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import { ProxyToolShell } from '../ProxyToolShell';
import {
  getToolRunSnapshot,
  __resetToolRunRegistry,
} from '@/lib/sharing/share-snapshot';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  // No 'tools' resources loaded on purpose — strings render as keys, which is
  // fine because the test locates the Run button by data-testid, not by text.
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: {} } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const SLUG = '/tools/seo/http-header-viewer';

beforeEach(() => {
  mockRun.mockClear();
  __resetToolRunRegistry();
});

describe('ProxyToolShell snapshot capture', () => {
  it('records the run snapshot so "Share" mints a non-blank share', async () => {
    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={makeI18n()}>
        <ProxyToolShell
          toolId="seo.http_header_viewer"
          toolFullSlug={SLUG}
          testidPrefix="proxy"
          inputs={<div />}
          buildInputs={() => ({ url: 'https://example.com' })}
          renderOutputs={(o) => <div data-testid="proxy-out">{JSON.stringify(o)}</div>}
          canRun
        />,
      </I18nextProvider>,
    );

    // Before any run: no snapshot recorded.
    expect(getToolRunSnapshot(SLUG)).toBeNull();

    await user.click(screen.getByTestId('proxy-run'));

    await waitFor(() => {
      const snap = getToolRunSnapshot(SLUG);
      expect(snap).not.toBeNull();
      expect(snap?.inputSnapshot).toEqual({ url: 'https://example.com' });
      expect(snap?.outputSnapshot).toEqual({ status_code: 200, server: 'cloudflare' });
    });
  });
});
