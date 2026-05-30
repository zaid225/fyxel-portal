import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Command, CommandList } from '@/components/ui/command';
import { ResultRow } from '@/components/layout/header/GlobalSearch/ResultRow';
import type { SearchableTool } from '@/lib/global-search-fuse';

// jsdom lacks ResizeObserver (used by cmdk internally) and scrollIntoView
// (called by cmdk for keyboard-selected items). Stub both per the per-test
// pattern documented in src/test/setup.ts and mirrored in AvatarEditor.test.tsx.
beforeEach(() => {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
});

// Badges use useTranslation; t() falls back to defaultValue in tests so
// mocking react-i18next with a pass-through is the canonical approach
// (matches AvatarEditor.test.tsx). This keeps the assertions on behaviour,
// not on translation key strings.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? _key,
    i18n: { language: 'en-US' },
  }),
}));

function tool(overrides: Partial<SearchableTool> = {}): SearchableTool {
  return {
    id: 't1', slug: 'json-to-csv', name: 'JSON to CSV', categoryId: 'c1', categorySlug: 'json-data',
    categoryName: 'JSON & Data', descriptionFirstLine: 'Convert JSON to CSV.', keywords: [], aliases: [],
    planGate: 'free', comingSoon: false, isAi: false, featured: false, icon: null, ...overrides,
  };
}

function renderRow(t: SearchableTool, onSelect = vi.fn()) {
  render(
    <Command shouldFilter={false}>
      <CommandList>
        <ResultRow tool={t} query="json" onSelect={onSelect} />
      </CommandList>
    </Command>,
  );
  return onSelect;
}

describe('ResultRow', () => {
  it('renders the tool name and description', () => {
    renderRow(tool());
    expect(screen.getByText('Convert JSON to CSV.')).toBeInTheDocument();
    // The highlight segmenter splits the name: <mark>JSON</mark><span> to CSV</span>
    // plus the description also contains "CSV" — use getAllByText to handle both.
    expect(screen.getAllByText(/CSV/).length).toBeGreaterThanOrEqual(1);
  });
  it('shows a Pro badge for pro-gated tools', () => {
    renderRow(tool({ planGate: 'pro' }));
    expect(screen.getByLabelText('Pro tool')).toBeInTheDocument();
  });
  it('shows a Soon badge and is non-interactive for coming-soon tools', async () => {
    const onSelect = renderRow(tool({ comingSoon: true }));
    expect(screen.getByLabelText('Coming soon')).toBeInTheDocument();
    const item = screen.getByRole('option');
    expect(item).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });
  it('calls onSelect with the tool when an active row is clicked', async () => {
    const onSelect = renderRow(tool());
    await userEvent.click(screen.getByRole('option'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
  });
});
