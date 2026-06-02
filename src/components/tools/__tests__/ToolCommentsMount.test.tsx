// Tests for ToolCommentsMount (T-236).
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ToolCommentsMount } from '../ToolCommentsMount';
import type { PublicTool } from '@/hooks/useToolsCatalog';

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

function makeTool(visibility?: 'public' | 'auth_only' | 'disabled'): PublicTool {
  return {
    id: 'text.case_converter',
    slug: 'case-converter',
    category_id: 'cat_text',
    name: 'Case Converter',
    description_md: '',
    input_type: 'text',
    output_type: 'text',
    plan_gate: 'free',
    metadata: visibility ? { comments: { visibility } } : null,
    sort_order: 0,
    is_active: true,
  } as PublicTool;
}

function renderWithProviders(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ToolCommentsMount', () => {
  it('mounts the section when visibility is public', async () => {
    renderWithProviders(<ToolCommentsMount tool={makeTool('public')} />);
    expect(await screen.findByTestId('tool-comments-mount')).toBeInTheDocument();
  });

  it('mounts the section when visibility is unset (default = public)', async () => {
    renderWithProviders(<ToolCommentsMount tool={makeTool()} />);
    expect(await screen.findByTestId('tool-comments-mount')).toBeInTheDocument();
  });

  it('mounts the section when visibility is auth_only', async () => {
    renderWithProviders(<ToolCommentsMount tool={makeTool('auth_only')} />);
    expect(await screen.findByTestId('tool-comments-mount')).toBeInTheDocument();
  });

  it('renders NOTHING when visibility is disabled', () => {
    renderWithProviders(<ToolCommentsMount tool={makeTool('disabled')} />);
    expect(screen.queryByTestId('tool-comments-mount')).not.toBeInTheDocument();
  });

  it('renders NOTHING when metadata is null and visibility key missing-only-on-purpose? — still default public', async () => {
    // Edge case: explicit `metadata: null` (not undefined) — same as unset → public.
    const t = makeTool();
    (t as { metadata: unknown }).metadata = null;
    renderWithProviders(<ToolCommentsMount tool={t} />);
    expect(await screen.findByTestId('tool-comments-mount')).toBeInTheDocument();
  });
});
