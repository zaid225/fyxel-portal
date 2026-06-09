// Smoke tests for image.profile_photo_maker.
// Render-only — the handler depends on Canvas which doesn't run cleanly in jsdom.
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ProfilePhotoMakerPage from '@/pages/tools/image/profile-photo-maker/ProfilePhotoMakerPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'image', name: 'X', icon: 'Y', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'image.profile_photo_maker', slug: 'profile-photo-maker', category_id: 'c', name: 'Profile Photo Maker', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/image/profile-photo-maker']}>
        <ProfilePhotoMakerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('ProfilePhotoMakerPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['image.profile_photo_maker']).toBeDefined(); });
  it('renders the run button, shape and size selects', () => {
    renderPage();
    expect(screen.getByTestId('ppm-run')).toBeInTheDocument();
    expect(screen.getByTestId('ppm-shape')).toBeInTheDocument();
    expect(screen.getByTestId('ppm-size')).toBeInTheDocument();
  });
  it('locale parity', () => {
    const block = (toolsEn as Record<string, unknown>).profile_photo_maker as Record<string, unknown>;
    expect(block).toBeDefined();
    expect(block).toHaveProperty('title');
    expect(block).toHaveProperty('shape_options');
  });
});
