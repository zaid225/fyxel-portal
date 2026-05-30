// Component tests for `ToolsNav` (sidebar PRD §6.2–§6.8 — the registry-driven
// Tools section; ToolsNav.tsx).
//
// Why this file matters
// ─────────────────────────────────────────────────────────────────────────
// ToolsNav is the "brain" of the sidebar: it owns the catalog fetch, the
// loading / error / empty / loaded state machine, the search box wiring, and
// the Radix accordion whose open-set is driven by the store normally and by
// the match-set transiently while searching. Every page in the portal renders
// it, so its four-state contract and its search→auto-expand behaviour are
// directly user-facing. This is the integration test the PRD calls out as the
// important one.
//
// Harness decisions
// ─────────────────────────────────────────────────────────────────────────
//   - Catalog is mocked at the `api.get` boundary (the same seam
//     `useFlag.test.tsx` established), because `useToolsCatalog` calls
//     `api.get('/api/tools?…')` directly. Per-test `mockResolvedValueOnce` /
//     `mockRejectedValue` keeps each spec deterministic.
//   - `sonner` is module-mocked so the dedup error-toast side effect doesn't
//     require a real <Toaster> in the tree (we assert the retry BUTTON, which
//     is the recoverable affordance; the toast itself is incidental chrome).
//   - REAL timers + `userEvent` + `findBy*`. TanStack Query's lifecycle uses
//     real microtasks that fake timers can deadlock (documented in
//     `useFlag.test.tsx`). The catalog query resolves naturally under
//     `findBy*` polling. The 150ms search debounce's `setTimeout`, however,
//     is starved by a bare `waitFor` under userEvent's scheduling, so the
//     search specs yield to the macrotask queue once via `flushSearchDebounce`
//     before asserting (a real-timer tick, NOT fake timers).
//   - The real `useSidebarStore` is rendered through and reset between tests
//     (localStorage cleared) so the accordion open-set starts clean.
//   - A fresh `QueryClient` per test (retry off) prevents cache bleed.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import type { ReactNode } from 'react';

// sonner is mocked BEFORE importing ToolsNav (vi.mock hoists). We only need
// the `toast.error` no-op so the error-effect doesn't throw without a Toaster.
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() },
}));

import { ToolsNav } from '@/components/layout/sidebar/ToolsNav';
import { api } from '@/lib/api';
import { useSidebarStore } from '@/stores/sidebarStore';
import type { PublicCategoriesResponse, PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import navEn from '../../../../../public/locales/en-US/nav.json';
import commonEn from '../../../../../public/locales/en-US/common.json';

// ─────────────────────────────────────────────────────────────────────────
// Harness.
// ─────────────────────────────────────────────────────────────────────────

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['nav', 'common'],
    defaultNS: 'nav',
    resources: { 'en-US': { nav: navEn, common: commonEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const i18n = makeI18n();

// Mirrors SEARCH_DEBOUNCE_MS in useSidebarSearch.ts — the window we must let
// elapse before search-driven filtering applies.
const DEBOUNCE_MS = 150;

/** Yield to the macrotask queue so the debounce `setTimeout` fires. */
async function flushSearchDebounce() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, DEBOUNCE_MS + 50));
  });
}

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
}

function renderToolsNav(client: QueryClient = makeClient()) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={['/dashboard']}>{children}</MemoryRouter>
        </QueryClientProvider>
      </I18nextProvider>
    );
  }
  return render(<ToolsNav />, { wrapper: Wrapper });
}

function makeTool(overrides: Partial<PublicTool> & Pick<PublicTool, 'id' | 'slug' | 'name'>): PublicTool {
  return {
    category_id: 'cat',
    description_md: null,
    input_type: 'text',
    output_type: 'text',
    plan_gate: 'free',
    metadata: null,
    sort_order: 0,
    is_active: true,
    created_at: null,
    ...overrides,
  };
}

function makeCatalog(): PublicCategory[] {
  return [
    {
      id: 'cat_text',
      slug: 'text',
      name: 'Text Tools',
      icon: 'Type',
      description: null,
      sort_order: 10,
      is_active: true,
      metadata: null,
      tools: [
        makeTool({ id: 'text.case', slug: 'case-converter', name: 'Case Converter' }),
        makeTool({ id: 'text.slug', slug: 'text-to-slug', name: 'Text to Slug' }),
      ],
    },
    {
      id: 'cat_code',
      slug: 'code',
      name: 'Code Tools',
      icon: 'Code2',
      description: null,
      sort_order: 20,
      is_active: true,
      metadata: null,
      tools: [
        makeTool({ id: 'code.beautify', slug: 'html-beautify', name: 'HTML Beautify' }),
        // A coming-soon tool: must render inert (aria-disabled, not a link).
        makeTool({
          id: 'code.minify',
          slug: 'js-minify',
          name: 'JS Minify',
          metadata: { comingSoon: true },
        }),
      ],
    },
  ];
}

function catalogResponse(): PublicCategoriesResponse {
  return { success: true, categories: makeCatalog() };
}

let apiGetSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  window.localStorage.clear();
  // Reset the persisted store so each test starts with no expanded categories.
  useSidebarStore.setState({ expandedCategorySlugs: [] });
  apiGetSpy = vi.spyOn(api, 'get');
});

afterEach(() => {
  apiGetSpy.mockRestore();
  window.localStorage.clear();
  useSidebarStore.setState({ expandedCategorySlugs: [] });
});

// ─────────────────────────────────────────────────────────────────────────
// State machine: loading.
// ─────────────────────────────────────────────────────────────────────────

describe('ToolsNav — loading state', () => {
  it('shows an aria-hidden skeleton while the catalog query is pending', () => {
    // Never resolves → stuck in the pending branch.
    apiGetSpy.mockImplementation(() => new Promise(() => {}));
    const { container } = renderToolsNav();

    // The skeleton list is aria-hidden so it isn't announced.
    const skeleton = container.querySelector('ul[aria-hidden="true"]');
    expect(skeleton).toBeInTheDocument();
    // No category names yet.
    expect(screen.queryByText('Text Tools')).not.toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// State machine: error → retry.
// ─────────────────────────────────────────────────────────────────────────

describe('ToolsNav — error state', () => {
  it('renders an error message with a working Retry button when the fetch rejects', async () => {
    apiGetSpy.mockRejectedValue(new Error('network down'));
    renderToolsNav();

    // Error copy + recoverable affordance.
    expect(await screen.findByText("Couldn't load tools.")).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(retry).toBeInTheDocument();
  });

  it('refetches and renders the catalog when Retry succeeds', async () => {
    // First call fails, the retry succeeds.
    apiGetSpy.mockRejectedValueOnce(new Error('network down'));
    apiGetSpy.mockResolvedValueOnce(catalogResponse());

    const user = userEvent.setup();
    renderToolsNav();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    await user.click(retry);

    // After the successful refetch the categories render.
    expect(await screen.findByText('Text Tools')).toBeInTheDocument();
    expect(screen.getByText('Code Tools')).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// State machine: empty.
// ─────────────────────────────────────────────────────────────────────────

describe('ToolsNav — empty state', () => {
  it('shows the global empty message when the catalog has zero categories', async () => {
    apiGetSpy.mockResolvedValueOnce({ success: true, categories: [] });
    renderToolsNav();

    expect(
      await screen.findByText('No tools available right now. Please check back soon.'),
    ).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// State machine: loaded.
// ─────────────────────────────────────────────────────────────────────────

describe('ToolsNav — loaded state', () => {
  it('renders every category from the mocked catalog', async () => {
    apiGetSpy.mockResolvedValueOnce(catalogResponse());
    renderToolsNav();

    expect(await screen.findByText('Text Tools')).toBeInTheDocument();
    expect(screen.getByText('Code Tools')).toBeInTheDocument();
  });

  it('renders an active tool as a navigable link to /tools/:category/:slug', async () => {
    apiGetSpy.mockResolvedValueOnce(catalogResponse());
    const user = userEvent.setup();
    renderToolsNav();

    // Expand the text category by clicking its accordion trigger.
    const textTrigger = await screen.findByRole('button', { name: /Text Tools/ });
    await user.click(textTrigger);

    const link = await screen.findByRole('link', { name: /Case Converter/ });
    expect(link).toHaveAttribute('href', '/tools/text/case-converter');
  });

  it('renders a coming-soon tool as inert (aria-disabled, not a link) with a Soon badge', async () => {
    apiGetSpy.mockResolvedValueOnce(catalogResponse());
    const user = userEvent.setup();
    renderToolsNav();

    const codeTrigger = await screen.findByRole('button', { name: /Code Tools/ });
    await user.click(codeTrigger);

    // The active tool is a link…
    expect(await screen.findByRole('link', { name: /HTML Beautify/ })).toBeInTheDocument();

    // …but the coming-soon one is NOT a link.
    expect(screen.queryByRole('link', { name: /JS Minify/ })).not.toBeInTheDocument();

    // It is announced as disabled and carries the Soon badge.
    const minifyText = screen.getByText('JS Minify');
    const inertRow = minifyText.closest('[aria-disabled="true"]');
    expect(inertRow).not.toBeNull();
    expect(within(inertRow as HTMLElement).getByLabelText('Coming soon')).toBeInTheDocument();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Search: filtering + auto-expand + clear-restores.
// ─────────────────────────────────────────────────────────────────────────

describe('ToolsNav — search', () => {
  it('filters visible tools and auto-expands the matching category on type', async () => {
    apiGetSpy.mockResolvedValueOnce(catalogResponse());
    const user = userEvent.setup();
    renderToolsNav();

    await screen.findByText('Text Tools');

    // Type a query that only matches "HTML Beautify" in the Code category.
    const search = screen.getByRole('searchbox', { name: 'Search tools' });
    await user.type(search, 'beautify');

    // Let the 150ms search debounce's setTimeout actually fire. A bare
    // `waitFor` starves the pending macrotask under userEvent's real-timer
    // scheduling, so we yield to the macrotask queue once before asserting.
    await flushSearchDebounce();

    // The matching tool surfaces (its category auto-opens transiently during
    // search, so the row is visible without a manual click). While searching,
    // the matched run of the name is wrapped in <mark>, which splits the
    // accessible-name text node — so we assert on the navigable href (the
    // stable contract) rather than the by-name role query.
    expect(
      document.querySelector('a[href="/tools/code/html-beautify"]'),
    ).toBeInTheDocument();

    // The non-matching category drops out entirely.
    expect(screen.queryByText('Text Tools')).not.toBeInTheDocument();
    // And the non-matching tool from the matching category is gone too.
    expect(
      document.querySelector('a[href="/tools/text/case-converter"]'),
    ).not.toBeInTheDocument();
  });

  it('shows the no-results message when nothing matches', async () => {
    apiGetSpy.mockResolvedValueOnce(catalogResponse());
    const user = userEvent.setup();
    renderToolsNav();

    await screen.findByText('Text Tools');

    const search = screen.getByRole('searchbox', { name: 'Search tools' });
    await user.type(search, 'zzz-nothing');
    await flushSearchDebounce();

    // nav:tools.no_results interpolates the trimmed query into the message.
    expect(screen.getByText('No tools match “zzz-nothing”.')).toBeInTheDocument();
  });

  it('restores the prior (all-categories) view when the search is cleared', async () => {
    apiGetSpy.mockResolvedValueOnce(catalogResponse());
    const user = userEvent.setup();
    renderToolsNav();

    await screen.findByText('Text Tools');

    const search = screen.getByRole('searchbox', { name: 'Search tools' });
    await user.type(search, 'beautify');
    await flushSearchDebounce();

    // Mid-search: Text Tools category is filtered out.
    expect(screen.queryByText('Text Tools')).not.toBeInTheDocument();

    // Clear via the X button (rendered only when there's a value).
    const clear = screen.getByRole('button', { name: 'Clear' });
    await user.click(clear);
    await flushSearchDebounce();

    // Both categories return — the pre-search view is restored.
    expect(screen.getByText('Text Tools')).toBeInTheDocument();
    expect(screen.getByText('Code Tools')).toBeInTheDocument();
  });
});
