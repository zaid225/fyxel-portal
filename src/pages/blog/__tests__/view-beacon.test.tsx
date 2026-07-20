// View beacon (blog-pillars §3b portal slice) — fire-once POST
// /api/blog/public/:slug/view after content render, sessionStorage-guarded
// per slug per session, ALWAYS silent on failure; view count shows in the
// meta line only when the JSON carries viewCount. Global fetch is stubbed —
// NO live API calls.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const template = typeof opts?.defaultValue === 'string' ? opts.defaultValue : key;
      return template.replace(/\{(\w+)(?:,[^}]*)?[^}]*\}/g, (_m, name: string) =>
        opts && name in opts ? String(opts[name]) : `{${name}}`,
      );
    },
    i18n: { language: 'en-US' },
  }),
}));

// The engagement block (Batch 2.5) pulls Clerk hooks — render signed-out so
// the page mounts without a ClerkProvider (this suite only exercises the
// beacon + views meta line; engagement behavior has its own suites).
//
// SignInButton MUST be mocked too: FollowButton (Batch 8) renders it on every
// post byline, and a missing named export resolves to `undefined` — React then
// throws "Element type is invalid" MID-RENDER and unmounts the whole page to
// an empty root. That silent unmount broke all 8 of this suite's tests the
// moment FollowButton landed (the live page was always fine — only the mock
// was stale). Keep this factory in sync with every Clerk export the reader
// tree imports.
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, getToken: async () => null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
  SignInButton: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ getAuthToken: async () => null, isAuthenticated: false, clerkLoaded: true }),
}));

import BlogPublicPage, { shouldFireViewBeacon } from '../BlogPublicPage';

function publicPost(
  slug: string,
  viewCount?: number | null,
  countsViews?: number,
  presentationCss?: string | null,
) {
  return {
    slug,
    title: 'Hello World',
    excerpt: 'An excerpt.',
    html: '<p>Body text for the reader.</p>',
    author: { username: 'zaid', avatarUrl: null },
    publishedAt: '2026-07-10T00:00:00.000Z',
    images: [],
    sources: [],
    counts: {
      likes: 1,
      dislikes: 0,
      comments: 2,
      ...(countsViews === undefined ? {} : { views: countsViews, uniqueViews: countsViews }),
    },
    ...(viewCount === undefined ? {} : { viewCount }),
    // B3-B: server-baked, server-sanitized theme token block. Absent by default
    // (older backend) so the reader degrades to the default look.
    ...(presentationCss === undefined ? {} : { presentationCss }),
    seo: null,
  };
}

const fetchMock = vi.fn();

function stubFetch(
  slug: string,
  opts: {
    viewCount?: number | null;
    countsViews?: number;
    beaconFails?: boolean;
    presentationCss?: string | null;
  } = {},
) {
  fetchMock.mockImplementation((url: unknown, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST' && u.includes('/view')) {
      if (opts.beaconFails) return Promise.reject(new TypeError('offline'));
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    // Engagement block's comments list (Batch 2.5) — empty page keeps the
    // section quiet so these beacon tests stay focused.
    if (u.includes('/comments')) {
      return Promise.resolve(
        new Response(JSON.stringify({ success: true, data: { items: [], nextCursor: null } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    return Promise.resolve(
      new Response(
        JSON.stringify({
          success: true,
          data: publicPost(slug, opts.viewCount, opts.countsViews, opts.presentationCss),
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );
  });
}

function beaconCalls(): Array<[string, RequestInit | undefined]> {
  return fetchMock.mock.calls
    .filter(([url, init]) => String(url).includes('/view') && (init as RequestInit | undefined)?.method === 'POST')
    .map(([url, init]) => [String(url), init as RequestInit | undefined]);
}

function renderPage(slug: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/blog/${slug}`]}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPublicPage />} />
          <Route path="/not-found" element={<div data-testid="nf" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('BlogPublicPage — view beacon', () => {
  it('fires the beacon ONCE after the post renders (keepalive POST)', async () => {
    stubFetch('post-once', { viewCount: 42 });
    renderPage('post-once');
    await screen.findByTestId('blog-post-title');

    const calls = beaconCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toContain('/api/blog/public/post-once/view');
    expect(calls[0]?.[1]).toMatchObject({ method: 'POST', keepalive: true });
    // Guard persisted for the session.
    expect(sessionStorage.getItem('fyxel.blog.viewed.post-once')).toBe('1');
  });

  it('does NOT fire again for the same slug in the same session', async () => {
    stubFetch('post-guarded');
    const first = renderPage('post-guarded');
    await screen.findByTestId('blog-post-title');
    expect(beaconCalls()).toHaveLength(1);
    first.unmount();

    renderPage('post-guarded');
    await screen.findByTestId('blog-post-title');
    expect(beaconCalls()).toHaveLength(1);
  });

  it('beacon failure is silent — the post still renders', async () => {
    stubFetch('post-failing-beacon', { beaconFails: true });
    renderPage('post-failing-beacon');
    expect(await screen.findByTestId('blog-post-title')).toHaveTextContent('Hello World');
  });

  it('shows the view count in the meta line when the JSON carries viewCount', async () => {
    stubFetch('post-views', { viewCount: 42 });
    renderPage('post-views');
    await screen.findByTestId('blog-post-title');
    expect(screen.getByTestId('blog-post-views')).toHaveTextContent('42');
  });

  it('reads counts.views — the LIVE Worker projection shape (contracts.ts + Batch 2-A)', async () => {
    stubFetch('post-counts-views', { countsViews: 7 });
    renderPage('post-counts-views');
    await screen.findByTestId('blog-post-title');
    expect(screen.getByTestId('blog-post-views')).toHaveTextContent('7');
  });

  it('tolerates an absent viewCount (older backend) — no views segment', async () => {
    stubFetch('post-no-views');
    renderPage('post-no-views');
    await screen.findByTestId('blog-post-title');
    expect(screen.queryByTestId('blog-post-views')).not.toBeInTheDocument();
  });

  it('shouldFireViewBeacon guards per slug (in-memory + sessionStorage)', () => {
    expect(shouldFireViewBeacon('unit-slug')).toBe(true);
    expect(shouldFireViewBeacon('unit-slug')).toBe(false);
    // A different slug is independent.
    expect(shouldFireViewBeacon('unit-slug-2')).toBe(true);
  });
});

// B3-B: the reader consumes the Worker's pre-baked, server-sanitized theme CSS
// (`presentationCss`) instead of resolving tokens from the ~59KB theme registry
// client-side. It inlines that block into a <style> SCOPED to the reader
// container so it never leaks to app chrome.
describe('BlogPublicPage — scoped theme CSS (presentationCss)', () => {
  it('inlines the server-scoped presentationCss into a <style> VERBATIM when present', async () => {
    // The Worker projection already scopes the block to [data-blog-reader-scope];
    // the reader injects it verbatim (no re-wrapping — that would nest selectors).
    const scoped = '[data-blog-reader-scope]{--background:#101014;--foreground:#f5f5f7;}';
    stubFetch('post-themed', { presentationCss: scoped });
    renderPage('post-themed');
    await screen.findByTestId('blog-post-title');

    const style = screen.getByTestId('blog-post-theme');
    expect(style.tagName).toBe('STYLE');
    expect(style.innerHTML).toBe(scoped);
    expect(screen.getByTestId('blog-post-root')).toHaveAttribute('data-blog-reader-scope');
  });

  it('renders NO theme <style> when presentationCss is absent (default look)', async () => {
    stubFetch('post-unthemed');
    renderPage('post-unthemed');
    await screen.findByTestId('blog-post-title');
    expect(screen.queryByTestId('blog-post-theme')).not.toBeInTheDocument();
  });
});
