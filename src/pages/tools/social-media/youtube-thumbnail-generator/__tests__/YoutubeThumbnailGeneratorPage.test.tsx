// Smoke tests for social_media.youtube_thumbnail_generator.
// Render-only: verifies registration + locale block. (Full render is skipped —
// the AI image-gen shell calls usePlan() → Clerk's useUser(), which needs a
// ClerkProvider not present in this lightweight harness; matches the OG /
// Instagram generator tests.)
import { describe, it, expect, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import YoutubeThumbnailGeneratorPage from '@/pages/tools/social-media/youtube-thumbnail-generator/YoutubeThumbnailGeneratorPage';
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
const TOOL: PublicTool = { id: 'social_media.youtube_thumbnail_generator', slug: 'youtube-thumbnail-generator', category_id: 'c', name: 'YouTube Thumbnail Generator', description_md: '', input_type: 'form', output_type: 'image', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
void render; void MemoryRouter; void I18nextProvider; void YoutubeThumbnailGeneratorPage; void makeI18n;
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('YoutubeThumbnailGeneratorPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['social_media.youtube_thumbnail_generator']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).youtube_thumbnail_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
    expect(block).toHaveProperty('prompt_label');
  });
});
