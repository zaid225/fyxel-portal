// AppearancePanel + LayoutPicker gating (P3-B). Plan/permission hooks (the
// `/api/me` feature-detection surface) are mocked so we can exercise the
// free→locked / paid→unlocked / super-admin→unlocked matrix without a live
// query. react-i18next echoes keys so assertions don't couple to copy.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

// Mutable mock state for the /api/me-derived hooks.
const planState = { planKey: 'free', isLoaded: true };
const permState = { isSuperAdmin: false };

vi.mock('@/hooks/usePlan', () => ({
  usePlan: () => ({
    name: 'Free',
    planKey: planState.planKey,
    status: 'active',
    label: 'Free',
    isPastDue: false,
    isLoaded: planState.isLoaded,
  }),
}));
vi.mock('@/hooks/usePermissions', () => ({
  usePermissions: () => ({
    permissions: [],
    roles: [],
    isSuperAdmin: permState.isSuperAdmin,
    hasSystemRole: false,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    hasPermission: () => false,
    hasAnyPermission: () => false,
    hasAllPermissions: () => false,
    hasRole: () => false,
  }),
}));

import { AppearancePanel } from '../AppearancePanel';
import { LayoutPicker } from '../LayoutPicker';
import { BlogWriterProvider } from '../BlogWriterContext';

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BlogWriterProvider>
          <AppearancePanel />
        </BlogWriterProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  planState.planKey = 'free';
  planState.isLoaded = true;
  permState.isSuperAdmin = false;
});

describe('AppearancePanel — plan gating (/api/me mocked)', () => {
  it('free plan locks pro layouts but leaves free layouts selectable', () => {
    renderPanel();
    // Pro layout locked: disabled card + tooltip wrapper + upgrade CTA present.
    expect(screen.getByTestId('blog-layout-card-magazine')).toBeDisabled();
    expect(screen.getByTestId('blog-layout-locked-magazine')).toBeInTheDocument();
    // Free layout is enabled and selecting it flows through the reducer.
    const editorial = screen.getByTestId('blog-layout-card-editorial');
    expect(editorial).not.toBeDisabled();
    fireEvent.click(editorial);
    expect(editorial).toHaveAttribute('data-selected', 'true');
    // classic (the default) is no longer selected.
    expect(screen.getByTestId('blog-layout-card-classic')).toHaveAttribute('data-selected', 'false');
  });

  it('paid plan unlocks pro layouts (selectable, no lock wrapper)', () => {
    planState.planKey = 'pro';
    renderPanel();
    const magazine = screen.getByTestId('blog-layout-card-magazine');
    expect(magazine).not.toBeDisabled();
    expect(screen.queryByTestId('blog-layout-locked-magazine')).not.toBeInTheDocument();
    fireEvent.click(magazine);
    expect(magazine).toHaveAttribute('data-selected', 'true');
  });

  it('super-admin unlocks pro layouts even on the free plan', () => {
    permState.isSuperAdmin = true;
    renderPanel();
    expect(screen.getByTestId('blog-layout-card-terminal')).not.toBeDisabled();
    expect(screen.queryByTestId('blog-layout-locked-terminal')).not.toBeInTheDocument();
  });

  it('keeps pro LOCKED while the plan is still loading (fail-safe)', () => {
    planState.isLoaded = false;
    renderPanel();
    expect(screen.getByTestId('blog-layout-card-magazine')).toBeDisabled();
  });

  it('renders the theme picker with a searchable, windowed grid', () => {
    renderPanel();
    expect(screen.getByTestId('blog-theme-picker')).toBeInTheDocument();
    expect(screen.getByTestId('blog-theme-search')).toBeInTheDocument();
    // Windowed: not all 262 swatches render at once.
    const swatches = screen.getAllByTestId(/^blog-theme-swatch-/);
    expect(swatches.length).toBeGreaterThan(0);
    expect(swatches.length).toBeLessThan(262);
  });
});

describe('LayoutPicker — pure prop gating', () => {
  function renderPicker(isProUnlocked: boolean, onChange = vi.fn()) {
    render(
      <MemoryRouter>
        <LayoutPicker value="classic" isProUnlocked={isProUnlocked} onChange={onChange} />
      </MemoryRouter>,
    );
    return onChange;
  }

  it('renders all 12 layout cards', () => {
    renderPicker(false);
    expect(screen.getAllByTestId(/^blog-layout-card-/)).toHaveLength(12);
  });

  it('locked pro card does not call onChange when clicked', () => {
    const onChange = renderPicker(false);
    fireEvent.click(screen.getByTestId('blog-layout-card-magazine'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('free card calls onChange with its id', () => {
    const onChange = renderPicker(false);
    fireEvent.click(screen.getByTestId('blog-layout-card-minimal'));
    expect(onChange).toHaveBeenCalledWith('minimal');
  });

  it('unlocked pro card calls onChange', () => {
    const onChange = renderPicker(true);
    fireEvent.click(screen.getByTestId('blog-layout-card-serif'));
    expect(onChange).toHaveBeenCalledWith('serif');
  });
});
