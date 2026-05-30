// Unit tests for sidebar badges (sidebar PRD §6.7 — Badges.tsx).
//
// Why this file matters
// ─────────────────────────────────────────────────────────────────────────
// `ToolBadges` is the only thing that visually distinguishes a brand-new,
// beta, paid, or coming-soon tool from an ordinary one in the dense Tools
// nav. Two contracts are load-bearing:
//   1. `isNew()` — a pure date predicate that must NOT mark stale or
//      malformed timestamps as new (a perpetually-"New" catalog erodes the
//      signal). It is `Date.now()`-relative, so the tests pin the boundary
//      with a frozen clock.
//   2. The badge SET + ORDER — New → Beta → Pro → Soon — and the rule that
//      `comingSoon` suppresses the other three (an inactive parent category
//      forces every child into coming-soon mode regardless of plan/beta/new).
//   3. Each pill carries an aria-label so screen readers announce the
//      abbreviation's meaning ("Soon" → "Coming soon", "Pro" → "Pro tool").
//
// i18n harness matches the established component-test convention
// (`TextToSlugPage.test.tsx`): a per-suite `i18next.createInstance()` wired
// through `I18nextProvider`, loading the REAL `en-US/nav.json` so the
// rendered labels are the production strings, not stubs.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import type { ReactElement } from 'react';

import { isNew, ToolBadges } from '@/components/layout/sidebar/Badges';
import type { PublicTool } from '@/hooks/useToolsCatalog';
import navEn from '../../../../../public/locales/en-US/nav.json';

// ─────────────────────────────────────────────────────────────────────────
// Harness.
// ─────────────────────────────────────────────────────────────────────────

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['nav'],
    defaultNS: 'nav',
    resources: { 'en-US': { nav: navEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const i18n = makeI18n();

function renderWithI18n(ui: ReactElement) {
  return render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);
}

function makeTool(overrides: Partial<PublicTool> = {}): PublicTool {
  return {
    id: 'tool.x',
    slug: 'tool-x',
    category_id: 'cat',
    name: 'Tool X',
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

const NOW = new Date('2026-05-30T12:00:00.000Z').getTime();
const DAY = 24 * 60 * 60 * 1000;

// ─────────────────────────────────────────────────────────────────────────
// isNew() — pure date predicate, frozen clock.
// ─────────────────────────────────────────────────────────────────────────

describe('isNew()', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is true for a timestamp within the 14-day window', () => {
    expect(isNew(new Date(NOW - 1 * DAY).toISOString())).toBe(true);
    expect(isNew(new Date(NOW - 13 * DAY).toISOString())).toBe(true);
  });

  it('is false for a timestamp older than 14 days', () => {
    expect(isNew(new Date(NOW - 15 * DAY).toISOString())).toBe(false);
    expect(isNew(new Date(NOW - 365 * DAY).toISOString())).toBe(false);
  });

  it('is false right at / past the 14-day boundary (strict <)', () => {
    // The window check is `now - ts < NEW_WINDOW_MS`, so exactly 14 days is
    // NOT new.
    expect(isNew(new Date(NOW - 14 * DAY).toISOString())).toBe(false);
  });

  it('is false for null', () => {
    expect(isNew(null)).toBe(false);
  });

  it('is false for undefined / missing', () => {
    expect(isNew(undefined)).toBe(false);
    expect(isNew()).toBe(false);
  });

  it('is false for an unparseable timestamp', () => {
    expect(isNew('not-a-date')).toBe(false);
    expect(isNew('')).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────
// ToolBadges — set, order, suppression, aria-labels.
// ─────────────────────────────────────────────────────────────────────────

describe('ToolBadges', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the Pro badge when plan_gate !== "free"', () => {
    renderWithI18n(<ToolBadges tool={makeTool({ plan_gate: 'pro' })} comingSoon={false} />);
    // aria-label is "Pro tool" per nav:badge.pro_tool.
    expect(screen.getByLabelText('Pro tool')).toBeInTheDocument();
    expect(screen.getByText('Pro')).toBeInTheDocument();
  });

  it('does NOT render the Pro badge for a free tool', () => {
    renderWithI18n(<ToolBadges tool={makeTool({ plan_gate: 'free' })} comingSoon={false} />);
    expect(screen.queryByLabelText('Pro tool')).not.toBeInTheDocument();
  });

  it('renders the Beta badge when metadata.beta === true', () => {
    renderWithI18n(<ToolBadges tool={makeTool({ metadata: { beta: true } })} comingSoon={false} />);
    expect(screen.getByLabelText('Beta')).toBeInTheDocument();
  });

  it('does NOT render Beta when metadata.beta is absent or not strictly true', () => {
    renderWithI18n(
      <ToolBadges tool={makeTool({ metadata: { beta: 'yes' } })} comingSoon={false} />,
    );
    expect(screen.queryByLabelText('Beta')).not.toBeInTheDocument();
  });

  it('renders the New badge when created_at is within the window', () => {
    renderWithI18n(
      <ToolBadges
        tool={makeTool({ created_at: new Date(NOW - 2 * DAY).toISOString() })}
        comingSoon={false}
      />,
    );
    expect(screen.getByLabelText('New')).toBeInTheDocument();
  });

  it('renders the Soon badge when comingSoon is true', () => {
    renderWithI18n(<ToolBadges tool={makeTool()} comingSoon />);
    // aria-label is "Coming soon" but the visible text is "Soon".
    expect(screen.getByLabelText('Coming soon')).toBeInTheDocument();
    expect(screen.getByText('Soon')).toBeInTheDocument();
  });

  it('comingSoon suppresses New / Beta / Pro and shows only Soon', () => {
    // Even a brand-new, beta, paid tool shows ONLY Soon when its parent
    // category is inactive — the coming-soon treatment wins.
    renderWithI18n(
      <ToolBadges
        tool={makeTool({
          plan_gate: 'pro',
          metadata: { beta: true },
          created_at: new Date(NOW - 1 * DAY).toISOString(),
        })}
        comingSoon
      />,
    );
    expect(screen.getByLabelText('Coming soon')).toBeInTheDocument();
    expect(screen.queryByLabelText('New')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Beta')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Pro tool')).not.toBeInTheDocument();
  });

  it('renders nothing for an ordinary free, non-beta, old, active tool', () => {
    const { container } = renderWithI18n(
      <ToolBadges
        tool={makeTool({ created_at: new Date(NOW - 100 * DAY).toISOString() })}
        comingSoon={false}
      />,
    );
    // No pills at all.
    expect(container.querySelectorAll('span[aria-label]')).toHaveLength(0);
  });

  it('emits badges in the canonical DOM order New → Beta → Pro', () => {
    renderWithI18n(
      <ToolBadges
        tool={makeTool({
          plan_gate: 'pro',
          metadata: { beta: true },
          created_at: new Date(NOW - 1 * DAY).toISOString(),
        })}
        comingSoon={false}
      />,
    );
    const labels = Array.from(
      document.querySelectorAll('span[aria-label]'),
    ).map((el) => el.getAttribute('aria-label'));
    expect(labels).toEqual(['New', 'Beta', 'Pro tool']);
  });
});
