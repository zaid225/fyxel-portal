// Track C §4 + scheduling — PublishPanel logic. The blog-api network functions
// are mocked at the module boundary (the REAL BlogApiError class is kept so
// instanceof branching stays honest); react-i18next's t echoes the key so
// assertions don't couple to English copy. No live API calls.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockPatch = vi.fn();
const mockPublish = vi.fn();
const mockUnpublish = vi.fn();
const mockSchedule = vi.fn();
const mockUnschedule = vi.fn();
const mockQuota = vi.fn();

vi.mock('../blog-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../blog-api')>();
  return {
    ...actual,
    patchBlogPost: (...args: unknown[]) => mockPatch(...args),
    publishBlogPost: (...args: unknown[]) => mockPublish(...args),
    unpublishBlogPost: (...args: unknown[]) => mockUnpublish(...args),
    scheduleBlogPost: (...args: unknown[]) => mockSchedule(...args),
    unscheduleBlogPost: (...args: unknown[]) => mockUnschedule(...args),
    getBlogMonthlyQuota: (...args: unknown[]) => mockQuota(...args),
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
  const onScheduled = vi.fn();
  const onUnscheduled = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <PublishPanel
        draftId="post-1"
        title="Héllo World!"
        published={null}
        scheduled={null}
        onPublished={onPublished}
        onUnpublished={onUnpublished}
        onScheduled={onScheduled}
        onUnscheduled={onUnscheduled}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onPublished, onUnpublished, onScheduled, onUnscheduled };
}

beforeEach(() => {
  mockPatch.mockReset().mockResolvedValue(undefined);
  mockPublish.mockReset();
  mockUnpublish.mockReset().mockResolvedValue(undefined);
  mockSchedule.mockReset();
  mockUnschedule.mockReset().mockResolvedValue(undefined);
  // Default: no quota reported → the meter self-hides.
  mockQuota.mockReset().mockResolvedValue(null);
});

describe('PublishPanel — unpublished form', () => {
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

  it('publishes now: PATCHes visibility, POSTs the slug, reports slug + publicUrl', async () => {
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
    expect(inline).toHaveTextContent('BLOG_SLUG_TAKEN');
    expect(onPublished).not.toHaveBeenCalled();
    expect(screen.queryByTestId('blog-publish-error')).not.toBeInTheDocument();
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
});

describe('PublishPanel — scheduling', () => {
  it('schedules: switching to Schedule reveals the picker, then POSTs the future time', async () => {
    mockSchedule.mockResolvedValue({ scheduled: true, scheduledAt: '2099-01-01T00:00:00.000Z', slug: 'hello-world' });
    const { onScheduled } = renderPanel();
    fireEvent.click(screen.getByTestId('blog-timing-schedule'));
    // Default schedule value is ~60min out → valid → the confirmation shows.
    expect(screen.getByTestId('blog-schedule-confirm')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('blog-schedule-run'));
    await waitFor(() => expect(onScheduled).toHaveBeenCalledTimes(1));
    expect(mockPatch).toHaveBeenCalledWith('post-1', { visibility: 'public' });
    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(onScheduled).toHaveBeenCalledWith({ slug: 'hello-world', scheduledAt: '2099-01-01T00:00:00.000Z' });
  });

  it('rejects a too-soon schedule (disabled Schedule button + hint)', () => {
    renderPanel();
    fireEvent.click(screen.getByTestId('blog-timing-schedule'));
    // The date defaults to today; forcing the TIME to 00:00 puts the combined
    // date-time in the past (any run after 00:10) → too-soon → invalid.
    fireEvent.change(screen.getByTestId('blog-schedule-time'), { target: { value: '00:00' } });
    expect(screen.getByTestId('blog-schedule-invalid')).toBeInTheDocument();
    expect(screen.getByTestId('blog-schedule-run')).toBeDisabled();
  });

  it('scheduled banner: Publish now publishes with the scheduled slug', async () => {
    mockPublish.mockResolvedValue({
      id: 'post-1',
      slug: 'live-post',
      status: 'published',
      publicUrl: 'https://app.fyxel.dev/blog/live-post',
    });
    const { onPublished } = renderPanel({
      scheduled: { slug: 'live-post', scheduledAt: '2099-01-01T00:00:00.000Z' },
    });
    expect(screen.getByTestId('blog-scheduled-banner')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('blog-publish-now'));
    await waitFor(() => expect(onPublished).toHaveBeenCalledTimes(1));
    expect(mockPublish).toHaveBeenCalledWith('post-1', 'live-post');
  });

  it('scheduled banner: Cancel unschedules', async () => {
    const { onUnscheduled } = renderPanel({
      scheduled: { slug: 'live-post', scheduledAt: '2099-01-01T00:00:00.000Z' },
    });
    fireEvent.click(screen.getByTestId('blog-unschedule'));
    await waitFor(() => expect(onUnscheduled).toHaveBeenCalledTimes(1));
    expect(mockUnschedule).toHaveBeenCalledWith('post-1');
  });
});

describe('PublishPanel — live (published) state', () => {
  it('published banner: URL, View live opens a new tab, Save & republish re-publishes, Unpublish reverts', async () => {
    mockPublish.mockResolvedValue({
      id: 'post-1',
      slug: 'live-post',
      status: 'published',
      publicUrl: 'https://app.fyxel.dev/blog/live-post',
    });
    const { onPublished, onUnpublished } = renderPanel({
      published: { slug: 'live-post', publicUrl: 'https://app.fyxel.dev/blog/live-post' },
    });
    expect(screen.getByTestId('blog-published-url')).toHaveTextContent('https://app.fyxel.dev/blog/live-post');
    const viewLive = screen.getByTestId('blog-view-live');
    expect(viewLive).toHaveAttribute('target', '_blank');
    expect(viewLive).toHaveAttribute('href', 'https://app.fyxel.dev/blog/live-post');

    // Save & republish uses the SAME slug and does NOT PATCH visibility.
    fireEvent.click(screen.getByTestId('blog-republish'));
    await waitFor(() => expect(onPublished).toHaveBeenCalledTimes(1));
    expect(mockPublish).toHaveBeenCalledWith('post-1', 'live-post');
    expect(mockPatch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('blog-unpublish'));
    await waitFor(() => expect(onUnpublished).toHaveBeenCalledTimes(1));
    expect(mockUnpublish).toHaveBeenCalledWith('post-1');
  });
});

describe('PublishPanel — autosave gate (never bakes stale content)', () => {
  it('unpublished: a pending autosave disables Publish and shows the waiting hint', () => {
    renderPanel({ saving: true });
    expect(screen.getByTestId('blog-publish-run')).toBeDisabled();
    expect(screen.getByTestId('blog-publish-saving-hint')).toBeInTheDocument();
  });

  it('live: a pending autosave disables Save & republish (would push stale content)', () => {
    renderPanel({
      saving: true,
      published: { slug: 'live-post', publicUrl: 'https://app.fyxel.dev/blog/live-post' },
    });
    expect(screen.getByTestId('blog-republish')).toBeDisabled();
    expect(screen.getByTestId('blog-publish-saving-hint')).toBeInTheDocument();
  });

  it('scheduled: a pending autosave disables Publish now', () => {
    renderPanel({
      saving: true,
      scheduled: { slug: 'live-post', scheduledAt: '2099-01-01T00:00:00.000Z' },
    });
    expect(screen.getByTestId('blog-publish-now')).toBeDisabled();
  });

  it('once autosave settles (saving=false) the primary action re-enables', () => {
    renderPanel({ saving: false });
    expect(screen.getByTestId('blog-publish-run')).not.toBeDisabled();
    expect(screen.queryByTestId('blog-publish-saving-hint')).not.toBeInTheDocument();
  });
});

describe('PublishPanel — monthly quota meter', () => {
  it('renders the meter when the backend reports a limit', async () => {
    mockQuota.mockResolvedValue({ used: 2, limit: 5 });
    renderPanel();
    expect(await screen.findByTestId('blog-quota-meter')).toBeInTheDocument();
    expect(screen.queryByTestId('blog-quota-over')).not.toBeInTheDocument();
  });

  it('over-limit shows the limit message and disables Publish', async () => {
    mockQuota.mockResolvedValue({ used: 5, limit: 5 });
    renderPanel();
    expect(await screen.findByTestId('blog-quota-over')).toBeInTheDocument();
    expect(screen.getByTestId('blog-publish-run')).toBeDisabled();
  });

  it('hides the meter when the backend reports no limit (unlimited / absent)', async () => {
    mockQuota.mockResolvedValue({ used: 3, limit: null });
    renderPanel();
    await waitFor(() => expect(mockQuota).toHaveBeenCalled());
    expect(screen.queryByTestId('blog-quota-meter')).not.toBeInTheDocument();
  });
});
