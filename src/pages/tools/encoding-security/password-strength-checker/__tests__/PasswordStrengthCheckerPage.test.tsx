import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';

import PasswordStrengthCheckerPage from '@/pages/tools/encoding-security/password-strength-checker/PasswordStrengthCheckerPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = { id: 'cat_encoding_security', slug: 'encoding-security', name: 'Encoding & Security', icon: 'Shield', description: '.', sort_order: 70, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'encoding_security.password_strength_checker', slug: 'password-strength-checker', category_id: 'cat_encoding_security', name: 'Password Strength Checker', description_md: '.', input_type: 'text', output_type: 'json', plan_gate: 'free', metadata: null, sort_order: 3, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/password-strength-checker']}>
        <PasswordStrengthCheckerPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('PasswordStrengthCheckerPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.password_strength_checker']).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('encoding-security', 'password-strength-checker')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Password|Strength/i, level: 1 })).toBeInTheDocument();
  });
});
