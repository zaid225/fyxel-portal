// Smoke tests for student.text_to_speech.
// jsdom does not expose `speechSynthesis`, so the page renders the
// `unsupported` Alert — which is the explicit graceful-degradation contract.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// Radix `<Slider>` reads ResizeObserver, which jsdom lacks. Polyfill
// once per file so the slider primitive doesn't throw on mount.
beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class StubResizeObserver {
      observe(): void { /* noop */ }
      unobserve(): void { /* noop */ }
      disconnect(): void { /* noop */ }
    }
    (globalThis as unknown as { ResizeObserver: typeof StubResizeObserver }).ResizeObserver = StubResizeObserver;
  }
});

vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import TextToSpeechPage from '@/pages/tools/student/text-to-speech/TextToSpeechPage';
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
const CAT: PublicCategory = { id: 'cat_student', slug: 'student', name: 'Student & Academic', icon: 'GraduationCap', description: '', sort_order: 125, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'student.text_to_speech', slug: 'text-to-speech', category_id: 'cat_student', name: 'Text to Speech', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 125, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/student/text-to-speech']}>
        <TextToSpeechPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('TextToSpeechPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['student.text_to_speech']).toBeDefined();
  });
  it('renders the heading', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Text to Speech/i, level: 1 })).toBeInTheDocument();
  });
  it('renders the textarea', () => {
    renderPage();
    expect(screen.getByTestId('tts-text')).toBeInTheDocument();
  });
  it('shows unsupported alert when Speech Synthesis API is absent (jsdom env)', () => {
    renderPage();
    // jsdom does not expose `speechSynthesis` — page degrades to the
    // unsupported alert. Real browsers (Chrome/Edge/Safari/Firefox)
    // will hide it and surface the voice picker + controls.
    expect(screen.getByTestId('tts-unsupported')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).text_to_speech as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'voice_label', 'rate_label', 'pitch_label', 'volume_label', 'play', 'pause', 'stop', 'unsupported']) {
      expect(block).toHaveProperty(k);
    }
  });
});
