// Smoke tests for ai.video_detection (upload-only async page — the YouTube-URL
// mode was retired from the UI 2026-07-22; its pipeline + locale keys stay dark).
// Render-only — the real flow needs the fyxel-backend `/api/detect/*` pipeline
// (presigned upload → poll), so we assert idle + gated chrome and locale parity
// rather than driving the network.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// The analysis-options fieldset uses the Radix <Switch>, which reads element
// size via ResizeObserver — absent in jsdom. Polyfill it per-file (the global
// setup deliberately keeps such shims local; see src/test/setup.ts).
beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) {
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AiVideoDetectorPage from '@/pages/tools/ai/ai-video-detector/AiVideoDetectorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// usePlan reads the shared TanStack `['me']` cache — mock to avoid a
// QueryClientProvider. Free plan → the pro gate panel must render.
const usePlanMock = vi.hoisted(() =>
  vi.fn(() => ({
    name: 'Free',
    planKey: 'free',
    status: 'active',
    label: 'Free',
    isPastDue: false,
    isLoaded: true,
  })),
);
vi.mock('@/hooks/usePlan', () => ({ usePlan: usePlanMock }));

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = { id: 'c', slug: 'ai', name: 'AI', icon: 'Sparkles', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'ai.video_detection', slug: 'ai-video-detector', category_id: 'c', name: 'AI Video Detector', description_md: '', input_type: 'file', output_type: 'json', plan_gate: 'pro', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/ai/ai-video-detector']}>
        <AiVideoDetectorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('AiVideoDetectorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['ai.video_detection']).toBeDefined();
  });

  it('locale parity — the video_detection block carries the page keys', () => {
    const block = (toolsEn as Record<string, unknown>).video_detection as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const key of [
      'title',
      'input_heading',
      'input_intro',
      'video_upload_label',
      'dropzone_hint',
      'choose_file',
      'analyze',
      'status_submitting',
      'status_uploading',
      'status_queued',
      'status_processing',
      'results_heading',
      'anomalies_heading',
      'no_anomalies',
      'probability_readout',
      'verdict_likely_ai',
      'verdict_uncertain',
      'verdict_likely_real',
      'caveats_heading',
      'what_this_means',
      'pro_required_title',
      'limited_analysis_title',
      'limited_analysis_body',
      'model_coverage',
      'timeline_heading',
      'tiers_heading',
      'tier_provenance',
      'tier_onnx',
      'tier_vision',
      'tier_audio',
      'provenance_title',
      'evidence_heading',
      'export_group',
      'export_pdf',
      'export_word',
      'export_markdown',
      'export_json',
      'meta_audio_checked',
      'analysis_options',
      'option_video_label',
      'option_audio_label',
      'thumb_heading',
      'thumb_intro',
      'thumb_cta',
      'thumb_caveat',
    ]) {
      expect(block, `missing tools:video_detection.${key}`).toHaveProperty(key);
    }
  });

  it('renders the upload-only surface and gates the run button (Free plan)', () => {
    renderPage();
    // The YouTube-URL mode is retired from the UI — no tabs, no URL input.
    expect(screen.queryByTestId('aivid-tab-youtube')).not.toBeInTheDocument();
    expect(screen.queryByTestId('aivid-url')).not.toBeInTheDocument();
    // The dropzone is mounted directly.
    expect(screen.getByTestId('aivid-file')).toBeInTheDocument();
    // Free plan → run gated, upsell shown, output placeholder present.
    expect(screen.getByTestId('aivid-run-upload')).toBeDisabled();
    expect(screen.getByTestId('aivid-gate')).toBeInTheDocument();
    expect(screen.getByTestId('aivid-placeholder')).toBeInTheDocument();
  });

  it('hides the gate and enables the upload picker for a Pro plan', () => {
    usePlanMock.mockReturnValueOnce({
      name: 'Pro', planKey: 'pro', status: 'active', label: 'Pro', isPastDue: false, isLoaded: true,
    });
    renderPage();
    expect(screen.queryByTestId('aivid-gate')).not.toBeInTheDocument();
    // The file picker is enabled (not gated)…
    expect(screen.getByTestId('aivid-pick')).not.toBeDisabled();
    // …run stays disabled until a file is chosen — not because of the gate.
    expect(screen.getByTestId('aivid-run-upload')).toBeDisabled();
  });
});
