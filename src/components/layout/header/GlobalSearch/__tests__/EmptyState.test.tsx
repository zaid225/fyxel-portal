import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Command, CommandList } from '@/components/ui/command';
import { EmptyState } from '@/components/layout/header/GlobalSearch/EmptyState';
import type { SearchableTool } from '@/lib/global-search-fuse';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_k: string, o?: any) => o?.defaultValue ?? _k }) }));

function tool(id: string, over: Partial<SearchableTool> = {}): SearchableTool {
  return {
    id, slug: id, name: `Tool ${id}`, categoryId: 'c1', categorySlug: 'cat', categoryName: 'Cat',
    descriptionFirstLine: '', keywords: [], aliases: [], planGate: 'free', comingSoon: false, isAi: false, featured: false, icon: null, ...over,
  };
}

function renderEmpty(sections: { recent: SearchableTool[]; featured: SearchableTool[]; ai: SearchableTool[] }) {
  render(
    <MemoryRouter>
      <Command shouldFilter={false}>
        <CommandList>
          <EmptyState sections={sections} query="" onSelect={vi.fn()} />
        </CommandList>
      </Command>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.ResizeObserver = class { observe(){} unobserve(){} disconnect(){} };
  Element.prototype.scrollIntoView = vi.fn();
});

describe('EmptyState', () => {
  it('renders only non-empty sections with their headings', () => {
    renderEmpty({ recent: [tool('a')], featured: [], ai: [tool('b', { isAi: true })] });
    expect(screen.getByText('Recently used')).toBeInTheDocument();
    expect(screen.getByText('AI tools')).toBeInTheDocument();
    expect(screen.queryByText('Featured')).not.toBeInTheDocument();
  });
  it('always renders the "View all tools" link', () => {
    renderEmpty({ recent: [], featured: [], ai: [] });
    expect(screen.getByRole('option', { name: /View all tools/i })).toBeInTheDocument();
  });
});
