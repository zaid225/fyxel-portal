// Tests for social_media.reddit_video_downloader: registration/locale smoke +
// schema-driven URL validation (Task C-FE-media-social) + structured output
// rendering (title/subreddit meta, resolutions list, video/audio links, note).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import RedditVideoDownloaderPage from '@/pages/tools/social-media/reddit-video-downloader/RedditVideoDownloaderPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}
const CAT: PublicCategory = { id: 'c', slug: 'social-media', name: 'social_media', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'social_media.reddit_video_downloader', slug: 'reddit-video-downloader', category_id: 'c', name: 'Reddit Video Downloader', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/social-media/reddit-video-downloader']}>
        <RedditVideoDownloaderPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});
beforeEach(() => { mockRun.mockReset(); });

describe('RedditVideoDownloaderPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['social_media.reddit_video_downloader']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).reddit_video_downloader as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('RedditVideoDownloaderPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('reddit_video_downloader-run')).toBeDisabled();
    expect(screen.queryByTestId('reddit_video_downloader-in-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for a non-http(s) URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('reddit_video_downloader-in');
    await user.type(input, 'javascript:alert(1)');
    await waitFor(() => {
      expect(screen.getByTestId('reddit_video_downloader-in-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('reddit_video_downloader-run')).toBeDisabled();
  });

  it('clears the error and enables Run for a valid URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('reddit_video_downloader-in');
    await user.type(input, 'https://www.reddit.com/r/videos/comments/abc123/title/');
    await waitFor(() => {
      expect(screen.getByTestId('reddit_video_downloader-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('reddit_video_downloader-in-error')).not.toBeInTheDocument();
  });
});

describe('RedditVideoDownloaderPage — structured output', () => {
  it('renders title/subreddit, resolutions, and video/audio links + note', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        title: 'A great clip',
        subreddit: 'videos',
        video_url: 'https://v.redd.it/abc123/DASH_720.mp4',
        audio_url: 'https://v.redd.it/abc123/DASH_AUDIO_128.mp4',
        resolutions: [
          { quality: '720p', url: 'https://v.redd.it/abc123/DASH_720.mp4' },
          { quality: '480p', url: 'https://v.redd.it/abc123/DASH_480.mp4' },
        ],
        duration_s: 12,
        is_gif: false,
        note: 'Reddit serves video and audio as separate files — this tool does not mux them server-side.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('reddit_video_downloader-in');
    await user.type(input, 'https://www.reddit.com/r/videos/comments/abc123/title/');
    await waitFor(() => expect(screen.getByTestId('reddit_video_downloader-run')).toBeEnabled());
    await user.click(screen.getByTestId('reddit_video_downloader-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://www.reddit.com/r/videos/comments/abc123/title/' },
      }));
    });
    expect(await screen.findByTestId('reddit_video_downloader-title')).toHaveTextContent('A great clip');
    expect(screen.getByTestId('reddit_video_downloader-meta')).toHaveTextContent('videos');
    expect(screen.getByTestId('reddit_video_downloader-meta')).toHaveTextContent('12s');
    const resolutions = screen.getByTestId('reddit_video_downloader-resolutions');
    expect(resolutions).toHaveTextContent('720p');
    expect(resolutions).toHaveTextContent('480p');
    const videoLink = screen.getByTestId('reddit_video_downloader-video-link') as HTMLAnchorElement;
    expect(videoLink).toHaveAttribute('href', 'https://v.redd.it/abc123/DASH_720.mp4');
    expect(videoLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(videoLink).toHaveAttribute('target', '_blank');
    const audioLink = screen.getByTestId('reddit_video_downloader-audio-link') as HTMLAnchorElement;
    expect(audioLink).toHaveAttribute('href', 'https://v.redd.it/abc123/DASH_AUDIO_128.mp4');
    expect(audioLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByTestId('reddit_video_downloader-note')).toHaveTextContent('does not mux them server-side');
  });

  it('shows the GIF badge and hides the audio link when is_gif is true', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        title: 'A silly gif',
        subreddit: 'gifs',
        video_url: 'https://v.redd.it/xyz789/DASH_480.mp4',
        resolutions: [{ quality: '480p', url: 'https://v.redd.it/xyz789/DASH_480.mp4' }],
        duration_s: 3,
        is_gif: true,
        note: 'Reddit serves video and audio as separate files.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('reddit_video_downloader-in');
    await user.type(input, 'https://www.reddit.com/r/gifs/comments/xyz789/title/');
    await waitFor(() => expect(screen.getByTestId('reddit_video_downloader-run')).toBeEnabled());
    await user.click(screen.getByTestId('reddit_video_downloader-run'));

    expect(await screen.findByTestId('reddit_video_downloader-meta')).toHaveTextContent('GIF');
    expect(screen.queryByTestId('reddit_video_downloader-audio-link')).not.toBeInTheDocument();
  });
});
