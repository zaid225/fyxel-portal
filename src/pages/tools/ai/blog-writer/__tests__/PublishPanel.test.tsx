// Track C §4 — PublishPanel logic. The blog-api network functions are mocked
// at the module boundary (the REAL BlogApiError class is kept so instanceof
// branching stays honest); react-i18next's t echoes the key so assertions
// don't couple to English copy. No live API calls.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockPatch = vi.fn();
const mockPublish = vi.fn();
const mockUnpublish = vi.fn();

vi.mock('../blog-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../blog-api')>();
  return {
    ...actual,
    patchBlogPost: (...args: unknown[]) => mockPatch(...args),
    publishBlogPost: (...args: unknown[]) => mockPublish(...args),
    unpublishBlogPost: (...args: unknown[]) => mockUnpublish(...args),
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en-US' },
  }),
}));

import { PublishPanel } from '../PublishPanel';
import { BlogApiError } from '../blog-api';

function renderPanel(props: Partial<React.ComponentProps<typeof PublishPanel>> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onPublished = vi.fn();
  const onUnpublished = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <PublishPanel
        draftId="post-1"
        title="Héllo World!"
        published={null}
        onPublished={onPublished}
        onUnpublished={onUnpublished}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onPublished, onUnpublished };
}

beforeEach(() => {
  mockPatch.mockReset().mockResolvedValue(undefined);
  mockPublish.mockReset();
  mockUnpublish.mockReset().mockResolvedValue(undefined);
});

describe('PublishPanel', () => {
  it('auto-derives the slug from the title (slugify rules)', () => {
    renderPanel();
    expect(screen.getByTestId('blog-publish-slug')).toHaveValue('hello-world');
  });

  it('shows a live validity hint and disables Publish on an invalid slug', () => {
    renderPanel();
    fireEvent.change(screen.getByTestId('blog-publish-slug'), { target: { value: 'bad--slug-' } });
    expect(screen.getByTestId('blog-slug-invalid')).toBeInTheDocument();
    expect(screen.getByTestId('blog-publish-run')).toBeDisabled();
  });

  it('publishes: PATCHes visibility, POSTs the slug, reports slug + publicUrl', async () => {
    mockPublish.mockResolvedValue({
      id: 'post-1',
      title: null,
      slug: 'hello-world',
      status: 'published',
      visibility: 'public',
      publicUrl: 'https://app.fyxel.dev/blog/hello-world',
      updatedAt: null,
    });
    const { onPublished } = renderPanel();
    fireEvent.click(screen.getByTestId('blog-publish-run'));
    await waitFor(() => expect(onPublished).toHaveBeenCalledTimes(1));
    expect(mockPatch).toHaveBeenCalledWith('post-1', { visibility: 'public' });
    expect(mockPublish).toHaveBeenCalledWith('post-1', 'hello-world');
    expect(onPublished).toHaveBeenCalledWith({
      slug: 'hello-world',
      publicUrl: 'https://app.fyxel.dev/blog/hello-world',
    });
  });

  it('409 BLOG_SLUG_TAKEN renders INLINE under the slug field (no success)', async () => {
    mockPublish.mockRejectedValue(new BlogApiError('BLOG_SLUG_TAKEN', 409, 'taken'));
    const { onPublished } = renderPanel();
    fireEvent.click(screen.getByTestId('blog-publish-run'));
    const inline = await screen.findByTestId('blog-slug-error');
    // Mocked t echoes the key → the errors-namespace code renders inline.
    expect(inline).toHaveTextContent('BLOG_SLUG_TAKEN');
    expect(onPublished).not.toHaveBeenCalled();
    expect(screen.queryByTestId('blog-publish-error')).not.toBeInTheDocument();
    // Editing the slug clears the inline error.
    fireEvent.change(screen.getByTestId('blog-publish-slug'), { target: { value: 'hello-world-2' } });
    expect(screen.queryByTestId('blog-slug-error')).not.toBeInTheDocument();
  });

  it('other failures show the generic retry alert', async () => {
    mockPublish.mockRejectedValue(new BlogApiError('BLOG_NOT_PUBLISHABLE', 422, 'nope'));
    const { onPublished } = renderPanel();
    fireEvent.click(screen.getByTestId('blog-publish-run'));
    expect(await screen.findByTestId('blog-publish-error')).toBeInTheDocument();
    expect(onPublished).not.toHaveBeenCalled();
  });

  it('published banner: shows the URL, View live opens a new tab, Unpublish reverts', async () => {
    const { onUnpublished } = renderPanel({
      published: { slug: 'live-post', publicUrl: 'https://app.fyxel.dev/blog/live-post' },
    });
    expect(screen.getByTestId('blog-published-url')).toHaveTextContent('https://app.fyxel.dev/blog/live-post');
    const viewLive = screen.getByTestId('blog-view-live');
    expect(viewLive).toHaveAttribute('target', '_blank');
    expect(viewLive).toHaveAttribute('href', 'https://app.fyxel.dev/blog/live-post');
    fireEvent.click(screen.getByTestId('blog-unpublish'));
    await waitFor(() => expect(onUnpublished).toHaveBeenCalledTimes(1));
    expect(mockUnpublish).toHaveBeenCalledWith('post-1');
  });
});
