// Smoke tests for ai.timezone_convert.
// Render-only — handler depends on a heavy library / network API
// (LLM, pdf-lib, xlsx, heic2any, etc.) not suitable for jsdom.
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TimezoneConvertPage from '@/pages/tools/ai/timezone-convert/TimezoneConvertPage';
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
const CAT: PublicCategory = { id: 'c', slug: 'ai', name: 'X', icon: 'Y', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'ai.timezone_convert', slug: 'timezone-convert', category_id: 'c', name: 'Timezone Convert', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];
function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/ai/timezone-convert']}>
        <TimezoneConvertPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}
beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('TimezoneConvertPage', () => {
  it('is registered', () => { expect(SHIPPED_TOOL_PAGES['ai.timezone_convert']).toBeDefined(); });
  it('renders without crashing', () => {{
    renderPage();
  }});
});
