// QuotaUpsellActions only surfaces an upsell for genuine plan/quota/rate-limit
// errors — NOT for arbitrary tool failures (which previously rendered a
// misleading "Upgrade plan" CTA on any error, e.g. a broken YouTube fetch).
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { TestProviders } from '@/test/TestProviders';

function renderWith(code: string | null) {
  return render(
    <TestProviders>
      <QuotaUpsellActions errorCode={code} />
    </TestProviders>,
  );
}

describe('QuotaUpsellActions gating', () => {
  it('renders NOTHING for a generic tool error (no spurious upgrade CTA)', () => {
    const { container } = renderWith('HANDLER_THREW');
    expect(container).toBeEmptyDOMElement();
  });

  it('renders NOTHING for a not-implemented / upstream failure', () => {
    const { container } = renderWith('NOT_IMPLEMENTED');
    expect(container).toBeEmptyDOMElement();
  });

  it('renders NOTHING when there is no error code', () => {
    const { container } = renderWith(null);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the upgrade CTA for a plan gate', () => {
    renderWith('PLAN_GATE_REQUIRED');
    expect(screen.getByRole('link')).toHaveAttribute('href', '/pricing');
  });

  it('shows the plans CTA for a rate limit', () => {
    renderWith('RATE_LIMIT_EXCEEDED');
    expect(screen.getByRole('link')).toHaveAttribute('href', '/pricing');
  });
});
