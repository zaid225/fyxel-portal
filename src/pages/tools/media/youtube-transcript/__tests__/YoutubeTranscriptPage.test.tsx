// Tests for media.youtube_transcript: registration/locale smoke +
// schema-driven URL validation (Task C-FE-media-social) + structured output
// rendering (language chips + the full transcript text in a copyable block).
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

const { mockRun } = vi.hoisted(() => ({ mockRun: vi.fn() }));
vi.mock('@/lib/runners/proxy-runner', () => ({ proxyRunner: { run: mockRun } }));

import YoutubeTranscriptPage from '@/pages/tools/media/youtube-transcript/YoutubeTranscriptPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'media', name: 'media', icon: 'X', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'media.youtube_transcript', slug: 'youtube-transcript', category_id: 'c', name: 'Youtube Transcript', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/media/youtube-transcript']}>
        <YoutubeTranscriptPage category={CAT} tool={TOOL} />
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

describe('YoutubeTranscriptPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['media.youtube_transcript']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).youtube_transcript as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});

describe('YoutubeTranscriptPage — validation', () => {
  it('disables Run and has no error on an empty field', async () => {
    renderPage();
    expect(await screen.findByTestId('youtube_transcript-run')).toBeDisabled();
    expect(screen.queryByTestId('youtube_transcript-in-error')).not.toBeInTheDocument();
  });

  it('shows an inline error and keeps Run disabled for an invalid URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('youtube_transcript-in');
    await user.type(input, 'javascript:alert(1)');
    await waitFor(() => {
      expect(screen.getByTestId('youtube_transcript-in-error')).toBeInTheDocument();
    });
    expect(screen.getByTestId('youtube_transcript-run')).toBeDisabled();
  });

  it('clears the error and enables Run for a valid URL', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('youtube_transcript-in');
    await user.type(input, 'https://youtube.com/watch?v=dQw4w9WgXcQ');
    await waitFor(() => {
      expect(screen.getByTestId('youtube_transcript-run')).toBeEnabled();
    });
    expect(screen.queryByTestId('youtube_transcript-in-error')).not.toBeInTheDocument();
  });
});

describe('YoutubeTranscriptPage — structured output', () => {
  it('renders language chips and the full transcript text', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        video_id: 'dQw4w9WgXcQ',
        language: 'en',
        available_languages: [
          { code: 'en', name: 'English' },
          { code: 'es', name: 'Spanish' },
        ],
        segments: [
          { start_s: 0, dur_s: 2, text: 'Never gonna give you up' },
        ],
        text: 'Never gonna give you up, never gonna let you down.',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('youtube_transcript-in');
    await user.type(input, 'https://youtube.com/watch?v=dQw4w9WgXcQ');
    await waitFor(() => expect(screen.getByTestId('youtube_transcript-run')).toBeEnabled());
    await user.click(screen.getByTestId('youtube_transcript-run'));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({
        inputs: { url: 'https://youtube.com/watch?v=dQw4w9WgXcQ' },
      }));
    });
    const languages = await screen.findByTestId('youtube_transcript-languages');
    expect(languages).toHaveTextContent('English');
    expect(languages).toHaveTextContent('Spanish');
    expect(screen.getByTestId('youtube_transcript-text')).toHaveTextContent('Never gonna give you up, never gonna let you down.');
    expect(screen.getByTestId('youtube_transcript-copy')).toBeEnabled();
  });

  it('renders the empty-transcript fallback and disables copy when text is blank', async () => {
    mockRun.mockResolvedValue({
      ok: true,
      outputs: {
        video_id: 'dQw4w9WgXcQ',
        language: 'en',
        available_languages: [{ code: 'en', name: 'English' }],
        segments: [],
        text: '',
      },
      errorCode: null, errorMessage: null, durationMs: 5,
    });
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('youtube_transcript-in');
    await user.type(input, 'https://youtube.com/watch?v=dQw4w9WgXcQ');
    await waitFor(() => expect(screen.getByTestId('youtube_transcript-run')).toBeEnabled());
    await user.click(screen.getByTestId('youtube_transcript-run'));

    expect(await screen.findByTestId('youtube_transcript-text')).toHaveTextContent('No transcript text was found for this video.');
    expect(screen.getByTestId('youtube_transcript-copy')).toBeDisabled();
  });
});
