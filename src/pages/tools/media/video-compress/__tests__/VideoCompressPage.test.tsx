// Smoke tests for media.video_compress.
import { describe, it, expect, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import VideoCompressPage from '@/pages/tools/media/video-compress/VideoCompressPage';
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
const TOOL: PublicTool = { id: 'media.video_compress', slug: 'video-compress', category_id: 'c', name: 'Video Compress', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
void MemoryRouter; void VideoCompressPage; void render;
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('VideoCompressPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['media.video_compress']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).video_compress as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
  it('has copy for the speed + resolution controls', () => {
    const block = (toolsEn as Record<string, unknown>).video_compress as Record<string, unknown>;
    for (const k of ['speed_label', 'speed_fast', 'resolution_label', 'resolution_source', 'speed_hint']) {
      expect(block).toHaveProperty(k);
    }
    const shell = (toolsEn as Record<string, unknown>).shell as Record<string, unknown>;
    expect(shell).toHaveProperty('ffmpeg_encoding_pct');
  });
});
