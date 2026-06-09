// SuitesNav tests (SUITES-01 — ui-architecture-prd.md §33).
//
// Pins
//   1. Loading → renders the skeleton placeholder.
//   2. Data → renders one card per suite with title + tagline + tool count.
//   3. Error → renders nothing (non-blocking enhancement on the catalog).
//   4. Empty → renders nothing when the API returns zero suites.
//   5. Card links to the suite's primary category route (until /suites/<id>
//      ships) and carries the data-suite-id hook.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import type { Suite } from '@/hooks/useSuites';

// Drive the hook state directly.
const suitesState = vi.hoisted(() => ({
  data: undefined as Suite[] | undefined,
  isPending: false,
  isError: false,
}));

vi.mock('@/hooks/useSuites', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useSuites')>('@/hooks/useSuites');
  return {
    ...actual,
    useSuites: () => suitesState,
  };
});

import { SuitesNav } from '@/components/suites/SuitesNav';
import catalogEn from '../../../../public/locales/en-US/catalog.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['catalog'],
    defaultNS: 'catalog',
    resources: { 'en-US': { catalog: catalogEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

function renderNav() {
  return render(
    <MemoryRouter>
      <I18nextProvider i18n={makeI18n()}>
        <SuitesNav />
      </I18nextProvider>
    </MemoryRouter>,
  );
}

function makeSuite(over: Partial<Suite> = {}): Suite {
  return {
    id: 'ai_suite',
    title: 'AI Suite',
    tagline: 'Generate text & images',
    slug: '/suites/ai',
    primary_category_id: 'ai',
    hero_copy: 'hero',
    featured_tool_ids: ['ai.x', 'ai.y', 'ai.z'],
    color_token: 'primary_teal',
    icon: 'sparkles',
    ...over,
  };
}

beforeEach(() => {
  suitesState.data = undefined;
  suitesState.isPending = false;
  suitesState.isError = false;
});

describe('SuitesNav — state branches', () => {
  it('renders the skeleton while pending', () => {
    suitesState.isPending = true;
    const { container } = renderNav();
    // Section heading still renders; skeletons appear as aria-hidden list.
    expect(screen.getByTestId('suites-nav')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
    expect(screen.queryByTestId('suite-card')).toBeNull();
  });

  it('renders nothing on error', () => {
    suitesState.isError = true;
    renderNav();
    expect(screen.queryByTestId('suites-nav')).toBeNull();
  });

  it('renders nothing when there are no suites', () => {
    suitesState.data = [];
    renderNav();
    expect(screen.queryByTestId('suites-nav')).toBeNull();
  });
});

describe('SuitesNav — data render', () => {
  beforeEach(() => {
    suitesState.data = [
      makeSuite(),
      makeSuite({
        id: 'pdf_suite',
        title: 'PDF Suite',
        tagline: 'Edit, merge & split',
        slug: '/suites/pdf',
        primary_category_id: 'pdf',
        color_token: 'accent_red',
        icon: 'file-text',
        featured_tool_ids: ['pdf.merger'],
      }),
    ];
  });

  it('renders one card per suite with title + tagline', () => {
    renderNav();
    const cards = screen.getAllByTestId('suite-card');
    expect(cards).toHaveLength(2);
    expect(screen.getByText('AI Suite')).toBeInTheDocument();
    expect(screen.getByText('Generate text & images')).toBeInTheDocument();
    expect(screen.getByText('PDF Suite')).toBeInTheDocument();
  });

  it('renders a pluralized tool count per suite', () => {
    renderNav();
    expect(screen.getByText('3 tools')).toBeInTheDocument();
    expect(screen.getByText('1 tool')).toBeInTheDocument();
  });

  it('links each card to the primary category route', () => {
    renderNav();
    const ai = screen.getByText('AI Suite').closest('a');
    expect(ai).toHaveAttribute('href', '/tools/ai');
    const pdf = screen.getByText('PDF Suite').closest('a');
    expect(pdf).toHaveAttribute('href', '/tools/pdf');
  });

  it('exposes a per-suite data hook and accessible label', () => {
    renderNav();
    const card = screen.getByText('AI Suite').closest('a')!;
    expect(card).toHaveAttribute('data-suite-id', 'ai_suite');
    expect(within(card).getByText('Explore')).toBeInTheDocument();
  });
});
