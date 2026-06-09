// TeamsPlanGate smoke test (Phase A, 2026-06-03 Teams-plan plan §5.2).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Loading branch — when `useIsTeamsPlan` reports `isLoaded: false`,
//      the gate renders `loadingFallback` (default skeleton) and NOT
//      the children OR the upsell.
//   2. Non-Teams branch — when `isTeamsPlan: false`, renders the
//      default `<UpsellTeamsCard>` (or the custom `fallback` prop).
//   3. Teams branch — when `isTeamsPlan: true`, renders children +
//      the upsell is NOT in the tree.
//   4. Upsell CTA points at `/pricing` and is reachable by testid.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockUseIsTeamsPlan = vi.fn();
vi.mock('@/hooks/useIsTeamsPlan', () => ({
  useIsTeamsPlan: () => mockUseIsTeamsPlan(),
}));

import { TeamsPlanGate, UpsellTeamsCard } from '@/components/auth/TeamsPlanGate';

function renderGate(ui: Parameters<typeof render>[0]) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TeamsPlanGate', () => {
  it('renders the loading fallback when /api/me has not resolved', () => {
    mockUseIsTeamsPlan.mockReturnValue({ isTeamsPlan: null, isLoaded: false });
    renderGate(
      <TeamsPlanGate>
        <div data-testid="protected-content">protected</div>
      </TeamsPlanGate>,
    );
    expect(screen.getByTestId('teams-plan-gate-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
    expect(screen.queryByTestId('teams-plan-upsell-card')).not.toBeInTheDocument();
  });

  it('renders a custom loadingFallback when provided', () => {
    mockUseIsTeamsPlan.mockReturnValue({ isTeamsPlan: null, isLoaded: false });
    renderGate(
      <TeamsPlanGate loadingFallback={<div data-testid="my-loader">loading…</div>}>
        <div>protected</div>
      </TeamsPlanGate>,
    );
    expect(screen.getByTestId('my-loader')).toBeInTheDocument();
    expect(screen.queryByTestId('teams-plan-gate-loading')).not.toBeInTheDocument();
  });

  it('renders the default upsell card when the user is NOT on Teams', () => {
    mockUseIsTeamsPlan.mockReturnValue({ isTeamsPlan: false, isLoaded: true });
    renderGate(
      <TeamsPlanGate>
        <div data-testid="protected-content">protected</div>
      </TeamsPlanGate>,
    );
    expect(screen.getByTestId('teams-plan-upsell-card')).toBeInTheDocument();
    const cta = screen.getByTestId('teams-plan-upsell-cta');
    expect(cta).toHaveAttribute('href', '/pricing');
    expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
  });

  it('renders a custom fallback when provided + user is NOT on Teams', () => {
    mockUseIsTeamsPlan.mockReturnValue({ isTeamsPlan: false, isLoaded: true });
    renderGate(
      <TeamsPlanGate fallback={<div data-testid="custom-fallback">custom upsell</div>}>
        <div data-testid="protected-content">protected</div>
      </TeamsPlanGate>,
    );
    expect(screen.getByTestId('custom-fallback')).toBeInTheDocument();
    expect(screen.queryByTestId('teams-plan-upsell-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
  });

  it('renders children when the user IS on Teams', () => {
    mockUseIsTeamsPlan.mockReturnValue({ isTeamsPlan: true, isLoaded: true });
    renderGate(
      <TeamsPlanGate>
        <div data-testid="protected-content">protected</div>
      </TeamsPlanGate>,
    );
    expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    expect(screen.queryByTestId('teams-plan-upsell-card')).not.toBeInTheDocument();
  });

  it('UpsellTeamsCard standalone renders its CTA at /pricing', () => {
    renderGate(<UpsellTeamsCard />);
    const cta = screen.getByTestId('teams-plan-upsell-cta');
    expect(cta).toHaveAttribute('href', '/pricing');
  });
});
