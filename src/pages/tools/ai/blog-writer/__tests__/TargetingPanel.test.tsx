// P2-B — TargetingPanel wiring. Renders inside a real BlogWriterProvider so the
// SET_TARGETING / RESET_TARGETING round-trip through the reducer is exercised.
// react-i18next's t echoes the key (assertions stay copy-independent). Radix
// Select interactions are avoided (pointer-capture is unreliable under jsdom);
// the auto→override transition is driven through the plain audience inputs.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import { BlogWriterProvider } from '../BlogWriterContext';
import { TargetingPanel } from '../TargetingPanel';

function renderPanel() {
  render(
    <BlogWriterProvider>
      <TargetingPanel />
    </BlogWriterProvider>,
  );
}

describe('TargetingPanel', () => {
  it('starts in the auto state (badge shown, no reset button)', () => {
    renderPanel();
    expect(screen.getByTestId('blog-targeting-auto-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('blog-targeting-reset')).not.toBeInTheDocument();
  });

  it('renders the content-type select and all audience fields', () => {
    renderPanel();
    expect(screen.getByTestId('blog-content-type')).toBeInTheDocument();
    expect(screen.getByTestId('blog-audience-primary')).toBeInTheDocument();
    expect(screen.getByTestId('blog-audience-expertise')).toBeInTheDocument();
    expect(screen.getByTestId('blog-audience-intent')).toBeInTheDocument();
    expect(screen.getByTestId('blog-audience-region')).toBeInTheDocument();
    expect(screen.getByTestId('blog-audience-tone')).toBeInTheDocument();
  });

  it('editing an audience field overrides auto and reveals Reset; Reset restores auto', () => {
    renderPanel();
    fireEvent.change(screen.getByTestId('blog-audience-primary'), {
      target: { value: 'indie hackers' },
    });
    // Auto badge gone, reset appears, the value persisted through context.
    expect(screen.queryByTestId('blog-targeting-auto-badge')).not.toBeInTheDocument();
    const reset = screen.getByTestId('blog-targeting-reset');
    expect(screen.getByTestId('blog-audience-primary')).toHaveValue('indie hackers');

    fireEvent.click(reset);
    expect(screen.getByTestId('blog-targeting-auto-badge')).toBeInTheDocument();
    expect(screen.getByTestId('blog-audience-primary')).toHaveValue('');
  });
});
