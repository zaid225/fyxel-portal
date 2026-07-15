// P2-B — TagsInput chip create/select + slug validation. Controlled by a small
// harness; the tag directory fetch is mocked to an empty list (feature-detected
// suggestions are out of scope here). react-i18next's t echoes the key.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockListTags = vi.fn();
vi.mock('../blog-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../blog-api')>();
  return { ...actual, listBlogTags: (...args: unknown[]) => mockListTags(...args) };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en-US' } }),
}));

import { TagsInput } from '../TagsInput';
import { BLOG_TAGS_MAX, type BlogTag } from '@/lib/schemas/blog';

function Harness({ initial = [] as BlogTag[] }: { initial?: BlogTag[] }) {
  const [tags, setTags] = useState<BlogTag[]>(initial);
  return <TagsInput value={tags} onChange={setTags} />;
}

function renderInput(initial?: BlogTag[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Harness initial={initial} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockListTags.mockReset().mockResolvedValue([]);
});

describe('TagsInput', () => {
  it('adds a slugified chip on Enter and clears the input', () => {
    renderInput();
    const field = screen.getByTestId('blog-tags-field');
    fireEvent.change(field, { target: { value: 'Growth Marketing' } });
    // Live slug preview reflects the slugified value.
    expect(screen.getByTestId('blog-tags-preview')).toBeInTheDocument();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByTestId('blog-tag-chip-growth-marketing')).toHaveTextContent('Growth Marketing');
    expect(field).toHaveValue('');
  });

  it('rejects an invalid (too-short) tag and shows the validity hint', () => {
    renderInput();
    const field = screen.getByTestId('blog-tags-field');
    fireEvent.change(field, { target: { value: 'a' } });
    expect(screen.getByTestId('blog-tags-invalid')).toBeInTheDocument();
    fireEvent.keyDown(field, { key: 'Enter' });
    // No chip created for the invalid single char.
    expect(screen.queryByTestId('blog-tag-chip-a')).not.toBeInTheDocument();
  });

  it('ignores a duplicate tag slug', () => {
    renderInput([{ slug: 'seo', name: 'SEO' }]);
    const field = screen.getByTestId('blog-tags-field');
    fireEvent.change(field, { target: { value: 'seo' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getAllByTestId('blog-tag-chip-seo')).toHaveLength(1);
  });

  it('backspace on an empty input removes the last chip', () => {
    renderInput([
      { slug: 'one', name: 'One' },
      { slug: 'two', name: 'Two' },
    ]);
    const field = screen.getByTestId('blog-tags-field');
    fireEvent.keyDown(field, { key: 'Backspace' });
    expect(screen.queryByTestId('blog-tag-chip-two')).not.toBeInTheDocument();
    expect(screen.getByTestId('blog-tag-chip-one')).toBeInTheDocument();
  });

  it('removing via the chip X deletes that tag', () => {
    renderInput([{ slug: 'seo', name: 'SEO' }]);
    fireEvent.click(screen.getByTestId('blog-tag-remove-seo'));
    expect(screen.queryByTestId('blog-tag-chip-seo')).not.toBeInTheDocument();
  });

  it('disables the input at the tag cap', () => {
    const full: BlogTag[] = Array.from({ length: BLOG_TAGS_MAX }, (_, i) => ({
      slug: `t-${i}`,
      name: `T${i}`,
    }));
    renderInput(full);
    expect(screen.getByTestId('blog-tags-field')).toBeDisabled();
  });
});
