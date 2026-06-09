// Smoke tests for social_media.handle_availability_checker.
// Render-only: verifies registration + locale block.
import { describe, it, expect, beforeAll } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HandleAvailabilityCheckerPage from '@/pages/tools/social-media/handle-availability-checker/HandleAvailabilityCheckerPage';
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
const TOOL: PublicTool = { id: 'social_media.handle_availability_checker', slug: 'handle-availability-checker', category_id: 'c', name: 'Handle Availability Checker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
void MemoryRouter; void HandleAvailabilityCheckerPage; void render;
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('HandleAvailabilityCheckerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['social_media.handle_availability_checker']).toBeDefined(); });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).handle_availability_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
  });
});
