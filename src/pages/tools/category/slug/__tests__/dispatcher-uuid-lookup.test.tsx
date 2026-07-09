// Smoke test for ToolDetailPage's inventory tool_id resolution.
//
// What this pins (2026-05-30 — third routing bug fix)
// ─────────────────────────────────────────────────────────────────────────
// The backend writes `tools.id` as a RANDOM UUID and stores the inventory
// tool_id (e.g. `"code.html_beautify"`) inside `tools.metadata.tool_id`
// (see fyxel-backend/src/db/seeds/tools-inventory.ts:259). The
// SHIPPED_TOOL_PAGES registry is keyed by inventory tool_id. A naive
// `getShippedToolPage(tool.id)` against the UUID never matches —
// EVERY shipped tool would fall through to the legacy "Runner UI lands
// in Batch 04" placeholder, even after the slug normalizer fixed
// routing.
//
// The dispatcher's `resolveInventoryToolId(tool)` helper handles this:
//
//   1. If `tool.id` already looks like an inventory id
//      (`<category>.<name>` — single dot, no hyphens), use it as-is.
//      Covers the test fixture path + the fallback manifest path.
//   2. Else read `tool.metadata.tool_id` — the live API path.
//   3. Last resort: the raw `tool.id` (look up will miss → placeholder).
//
// This test pins all three branches.

import { describe, it, expect, vi } from 'vitest';

// Mock the engagement overlay — it pulls Clerk via FavoriteButton, and this
// dispatcher test doesn't stand up a ClerkProvider. The overlay is verified
// independently elsewhere; in dispatcher tests we just want a no-op mount.
vi.mock('@/components/tools/ToolEngagementOverlay', () => ({
  ToolEngagementOverlay: () => null,
}));
// Same reason for the comments section — it reads Clerk hooks and auto-mounts
// under the page (via ToolCommentsMount). Without this no-op it crashes the tree
// during the async settle. CommentsSection has its own dedicated test coverage.
vi.mock('@/components/comments/CommentsSection', () => ({
  CommentsSection: () => null,
}));
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ToolDetailPage from '@/pages/tools/category/slug';
import {
  TOOLS_CATALOG_QUERY_KEY,
  type PublicCategory,
} from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
}

/**
 * Mount the dispatcher with a seeded query cache so the catalog query
 * resolves synchronously to our fixture.
 */
function renderWithCatalog(
  url: string,
  categories: PublicCategory[],
): { client: QueryClient } {
  const client = makeQueryClient();
  // The shared catalog query now caches `{ categories, country }` (the
  // `useToolsCatalog` select projects back to `categories`), so seed that
  // shape rather than a bare array.
  client.setQueryData(TOOLS_CATALOG_QUERY_KEY, { categories, country: null });
  const i18n = makeI18n();

  render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/tools/:category/:slug" element={<ToolDetailPage />} />
            <Route path="/not-found" element={<div data-testid="not-found-page">404</div>} />
          </Routes>
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { client };
}

// Backend-style category — note `id` is a UUID and `tools[].id` is a UUID,
// with the inventory tool_id stashed under metadata. THIS is the actual
// wire shape from /api/tools.
function makeLiveCatalog(): PublicCategory[] {
  return [
    {
      id: 'cccccccc-1111-2222-3333-444455556666', // UUID
      slug: 'code',
      name: 'Code & Dev Tools',
      icon: 'Code2',
      description: 'Formatters etc.',
      sort_order: 40,
      is_active: true,
      metadata: null,
      tools: [
        {
          id: 'tttttttt-9999-8888-7777-666655554444', // UUID — NOT the inventory id
          slug: 'html-beautify',
          category_id: 'cccccccc-1111-2222-3333-444455556666',
          name: 'HTML Beautifier',
          description_md: 'Format HTML.',
          input_type: 'form',
          output_type: 'text',
          plan_gate: 'free',
          metadata: {
            tool_id: 'code.html_beautify', // inventory id stashed here
          },
          sort_order: 10,
          is_active: true,
        },
      ],
    },
  ];
}

describe('ToolDetailPage — inventory tool_id resolution', () => {
  it('resolves the shipped page when tool.id is a UUID and inventory id lives in metadata.tool_id (the LIVE API shape)', async () => {
    renderWithCatalog('/tools/code/html-beautify', makeLiveCatalog());

    // The shipped HtmlBeautifyPage renders a textarea with this testid.
    // If we end up on the legacy placeholder instead, this query fails.
    await waitFor(
      () => {
        expect(screen.getByTestId('html-beautify-input')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    // Sanity check: the page actually works end-to-end with fixture data.
    fireEvent.change(screen.getByTestId('html-beautify-input'), {
      target: { value: '<div><p>hi</p></div>' },
    });
    // Just verify the input took the value; the runner round-trip is
    // covered by HtmlBeautifyPage.test.tsx — here we only need the
    // shipped page to mount, not run.
    expect(
      (screen.getByTestId('html-beautify-input') as HTMLTextAreaElement).value,
    ).toContain('<div>');

    // And the legacy "Runner UI lands in Batch 04" placeholder must NOT be
    // visible — that text only lives in `ToolDetailView`.
    expect(
      screen.queryByText(/Runner UI lands in Batch 04/i),
    ).not.toBeInTheDocument();
  });

  it('falls back to the shipped page when the catalog query is empty (v1 fallback still works)', async () => {
    renderWithCatalog('/tools/code/html-beautify', []);

    await waitFor(
      () => {
        expect(screen.getByTestId('html-beautify-input')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByTestId('not-found-page')).not.toBeInTheDocument();
  });

  it('renders the legacy placeholder (not the shipped page) for an unshipped tool with a UUID id', async () => {
    const cats: PublicCategory[] = [
      {
        id: 'cat-uuid',
        slug: 'code',
        name: 'Code',
        icon: 'Code2',
        description: '',
        sort_order: 40,
        is_active: true,
        metadata: null,
        tools: [
          {
            id: 'tool-uuid-no-shipped',
            slug: 'random-future-tool',
            category_id: 'cat-uuid',
            name: 'Random Future Tool',
            description_md: 'todo',
            input_type: 'form',
            output_type: 'text',
            plan_gate: 'free',
            metadata: { tool_id: 'code.random_future_tool' },
            sort_order: 999,
            is_active: true,
          },
        ],
      },
    ];
    renderWithCatalog('/tools/code/random-future-tool', cats);

    await waitFor(
      () => {
        expect(screen.getByTestId('tool-runner-placeholder')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    // No shipped page exists for this tool_id → placeholder is correct
    // behaviour (this is the original T-69 contract).
  });
});
