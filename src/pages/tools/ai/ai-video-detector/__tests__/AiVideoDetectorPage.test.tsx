// Smoke tests for ai.video_detection (Batch V — live page).
// Render-only — the real flow needs the node media API (upload → job → poll),
// so network-bearing hooks are mocked at the file level.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AiVideoDetectorPage from '@/pages/tools/ai/ai-video-detector/AiVideoDetectorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// Clerk-backed auth (consumed by useVideoDetection) — never fires on render.
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    getAuthToken: async () => 'test-token',
    isAuthenticated: true,
    clerkLoaded: true,
  }),
}));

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

  it('locale parity — the video_detection block carries the live-page keys', () => {
    const block = (toolsEn as Record<string, unknown>).video_detection as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const key of [
      'title',
      'video_upload_label',
      'analyze',
      'results_heading',
      'frames_heading',
      'segments_heading',
      'verdict_likely_ai',
      'verdict_uncertain',
      'verdict_likely_real',
      'caveats_heading',
      'what_this_means',
      'pro_required_title',
      'export_cta',
    ]) {
      expect(block, `missing tools:video_detection.${key}`).toHaveProperty(key);
    }
  });

  it('renders the uploader and disables the run button while gated (Free plan)', () => {
    renderPage();
    expect(screen.getByTestId('aivid-file')).toBeInTheDocument();
    expect(screen.getByTestId('aivid-run')).toBeDisabled();
    expect(screen.getByTestId('aivid-gate')).toBeInTheDocument();
    expect(screen.getByTestId('aivid-placeholder')).toBeInTheDocument();
  });

  it('hides the gate and enables the uploader for a Pro plan', () => {
    usePlanMock.mockReturnValueOnce({
      name: 'Pro', planKey: 'pro', status: 'active', label: 'Pro', isPastDue: false, isLoaded: true,
    });
    renderPage();
    expect(screen.queryByTestId('aivid-gate')).not.toBeInTheDocument();
    expect(screen.getByTestId('aivid-file')).not.toBeDisabled();
    // Run stays disabled until a file is chosen — but not because of the gate.
    expect(screen.getByTestId('aivid-run')).toBeDisabled();
  });
});
