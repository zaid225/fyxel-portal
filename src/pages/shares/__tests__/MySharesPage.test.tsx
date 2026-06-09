// Smoke tests for the /shares "My shares" page (SHARE-LINK hardening).
//
// Pins
//   1. Header renders.
//   2. State branches: loading / error / empty / populated.
//   3. Derived status badge + privacy badge render per row.
//   4. Revoke button only shows for active shares; clicking opens the confirm
//      dialog and confirming calls the revoke mutation.
//   5. Locale parity for every my_shares.* key the page reads.
//
// Module-level mocks set hook output deterministically (mirrors the
// ReportsPage test approach — no QueryClient / fetch).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: true, isLoaded: true, getToken: async () => 'tok' }),
}));

// sonner toast — no-op spies.
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

// clipboard helper — always succeeds.
vi.mock('@/lib/sharing', async () => {
  const actual = await vi.importActual<typeof import('@/lib/sharing')>('@/lib/sharing');
  return {
    ...actual,
    copyToClipboard: vi.fn(async () => ({ ok: true })),
  };
});

vi.mock('@/lib/telemetry', () => ({
  telemetry: { shareCopied: vi.fn(), shareOpenedOnChannel: vi.fn() },
}));

const sharesState = {
  data: undefined as { data: unknown[]; pagination: unknown } | undefined,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
};
const revokeMutate = vi.fn();
const revokeState = { mutate: revokeMutate, isPending: false };

vi.mock('@/hooks/useShare', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useShare')>('@/hooks/useShare');
  return {
    ...actual,
    useMyShares: () => sharesState,
    useRevokeShare: () => revokeState,
  };
});

import MySharesPage from '@/pages/shares';
import sharingEn from '../../../../public/locales/en-US/sharing.json';
import errorsEn from '../../../../public/locales/en-US/errors.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['sharing', 'errors'],
    defaultNS: 'sharing',
    resources: { 'en-US': { sharing: sharingEn, errors: errorsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/shares']}>
        <MySharesPage />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

const activeRow = {
  short_code: 'abc12345',
  tool_slug: 'case-converter',
  title: 'My shared result',
  summary: null,
  privacy_mode: 'link-unlisted' as const,
  view_count: 5,
  last_viewed_at: null,
  created_at: '2026-06-03T00:00:00.000Z',
  expires_at: '2026-12-31T00:00:00.000Z',
  revoked_at: null,
};

const revokedRow = {
  ...activeRow,
  short_code: 'def67890',
  title: 'Revoked share',
  privacy_mode: 'link-private' as const,
  revoked_at: '2026-06-04T00:00:00.000Z',
};

beforeEach(() => {
  sharesState.data = undefined;
  sharesState.isLoading = false;
  sharesState.isError = false;
  revokeState.isPending = false;
  revokeMutate.mockReset();
  sharesState.refetch.mockReset();
});

describe('MySharesPage — layout', () => {
  it('renders the page heading', () => {
    sharesState.data = { data: [], pagination: { limit: 20, offset: 0, count: 0 } };
    renderPage();
    expect(screen.getByRole('heading', { name: /My shares/i, level: 1 })).toBeInTheDocument();
  });
});

describe('MySharesPage — state branches', () => {
  it('renders loading skeletons when isLoading', () => {
    sharesState.isLoading = true;
    renderPage();
    expect(screen.getByTestId('my-shares-loading')).toBeInTheDocument();
  });

  it('renders error alert when isError', () => {
    sharesState.isError = true;
    renderPage();
    expect(screen.getByTestId('my-shares-error')).toBeInTheDocument();
  });

  it('renders empty state when data is []', () => {
    sharesState.data = { data: [], pagination: { limit: 20, offset: 0, count: 0 } };
    renderPage();
    expect(screen.getByTestId('my-shares-empty')).toBeInTheDocument();
  });
});

describe('MySharesPage — populated list', () => {
  it('renders one row per share with status + privacy badges', () => {
    sharesState.data = {
      data: [activeRow, revokedRow],
      pagination: { limit: 20, offset: 0, count: 2 },
    };
    renderPage();
    expect(screen.getByTestId('my-shares-row-abc12345')).toBeInTheDocument();
    expect(screen.getByTestId('my-shares-row-def67890')).toBeInTheDocument();
    expect(screen.getByTestId('my-shares-row-abc12345').getAttribute('data-status')).toBe('active');
    expect(screen.getByTestId('my-shares-row-def67890').getAttribute('data-status')).toBe('revoked');
    // Privacy reflected in the data attr.
    expect(screen.getByTestId('my-shares-row-abc12345').getAttribute('data-privacy')).toBe('link-unlisted');
    expect(screen.getByTestId('my-shares-row-def67890').getAttribute('data-privacy')).toBe('link-private');
  });

  it('shows a revoke button only for active shares', () => {
    sharesState.data = {
      data: [activeRow, revokedRow],
      pagination: { limit: 20, offset: 0, count: 2 },
    };
    renderPage();
    expect(
      within(screen.getByTestId('my-shares-row-abc12345')).queryByTestId('my-shares-row-abc12345-revoke'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('my-shares-row-def67890')).queryByTestId('my-shares-row-def67890-revoke'),
    ).toBeNull();
  });

  it('opens the confirm dialog and calls revoke.mutate on confirm', () => {
    sharesState.data = {
      data: [activeRow],
      pagination: { limit: 20, offset: 0, count: 1 },
    };
    renderPage();
    fireEvent.click(screen.getByTestId('my-shares-row-abc12345-revoke'));
    expect(screen.getByTestId('my-shares-revoke-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('my-shares-revoke-confirm'));
    expect(revokeMutate).toHaveBeenCalledTimes(1);
    expect(revokeMutate.mock.calls[0][0]).toEqual({ shortCode: 'abc12345' });
  });
});

describe('MySharesPage — pagination', () => {
  it('hides pagination on a single short page', () => {
    sharesState.data = {
      data: [activeRow],
      pagination: { limit: 20, offset: 0, count: 1 },
    };
    renderPage();
    expect(screen.queryByTestId('my-shares-pagination')).toBeNull();
  });

  it('shows pagination + enables Next when the page is full', () => {
    sharesState.data = {
      data: Array.from({ length: 20 }, (_, i) => ({ ...activeRow, short_code: `code${i}` })),
      pagination: { limit: 20, offset: 0, count: 20 },
    };
    renderPage();
    expect(screen.getByTestId('my-shares-pagination')).toBeInTheDocument();
    expect(screen.getByTestId('my-shares-prev')).toBeDisabled();
    expect(screen.getByTestId('my-shares-next')).not.toBeDisabled();
  });
});

describe('MySharesPage — locale parity', () => {
  it('exposes every my_shares.* key the page reads', () => {
    const block = (sharingEn as { my_shares: Record<string, unknown> }).my_shares;
    for (const key of [
      'page_title', 'page_subtitle', 'untitled', 'views_count',
      'created_on', 'expires_on', 'expired_on', 'revoked_on', 'no_expiry',
      'loading',
    ]) {
      expect(block).toHaveProperty(key);
    }
    for (const p of ['link-public', 'link-unlisted', 'link-private']) {
      expect(block.privacy).toHaveProperty(p);
    }
    for (const s of ['active', 'revoked', 'expired']) {
      expect(block.status).toHaveProperty(s);
    }
    for (const a of ['copy_link', 'open', 'revoke']) {
      expect(block.actions).toHaveProperty(a);
    }
    for (const e of ['title', 'body']) {
      expect(block.error).toHaveProperty(e);
    }
    for (const em of ['title', 'body', 'cta']) {
      expect(block.empty).toHaveProperty(em);
    }
    for (const d of ['title', 'description', 'cancel', 'confirm', 'confirming']) {
      expect(block.revoke_dialog).toHaveProperty(d);
    }
    for (const tk of ['revoked', 'already_revoked']) {
      expect(block.toast).toHaveProperty(tk);
    }
  });
});
