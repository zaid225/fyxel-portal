// Smoke tests for BcryptHashPage (TOOL-encoding_security.bcrypt_hash).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import BcryptHashPage from '@/pages/tools/encoding-security/bcrypt-hash/BcryptHashPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US',
    fallbackLng: 'en-US',
    ns: ['tools'],
    defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_encoding_security',
  slug: 'encoding-security',
  name: 'Encoding & Security',
  icon: 'Lock',
  description: 'Encoding & security.',
  sort_order: 30,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'encoding_security.bcrypt_hash',
  slug: 'bcrypt-hash',
  category_id: 'cat_encoding_security',
  name: 'Bcrypt Hash',
  description_md: 'bcrypt hash.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 100,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/bcrypt-hash']}>
        <BcryptHashPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined },
      configurable: true,
    });
  }
});

describe('BcryptHashPage — registry', () => {
  it('is registered + fallback resolves', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.bcrypt_hash']).toBeDefined();
    expect(getShippedToolPage('encoding_security.bcrypt_hash')).toBeDefined();
    expect(findShippedToolFallback('encoding-security', 'bcrypt-hash')).not.toBeNull();
  });
});

describe('BcryptHashPage — render + happy path', () => {
  it('hashes a password with cost=4 and shows the hash + salt rows', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('bcrypt-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('bcrypt-password')) as HTMLInputElement,
      { target: { value: 'test-password' } },
    );
    fireEvent.change(
      (await screen.findByTestId('bcrypt-cost')) as HTMLInputElement,
      { target: { value: '4' } },
    );
    await user.click(screen.getByTestId('bcrypt-run'));

    const hashRow = await screen.findByTestId('bcrypt-row-hash');
    expect(hashRow.textContent).toMatch(/\$2[axyb]\$04\$/);
    expect(screen.getByTestId('bcrypt-row-salt')).toBeInTheDocument();
    expect(screen.getByTestId('bcrypt-cost-badge').textContent).toContain('4');
    expect(screen.getByTestId('bcrypt-rounds-badge').textContent).toContain('16');
  });
});

describe('BcryptHashPage — runner contracts (direct)', () => {
  it('cost is clamped to the [4, 15] range (low end)', async () => {
    // Test the LOW-side clamp because cost=15 takes ~10s in jsdom — too
    // slow for the 5s test timeout. cost=-100 clamps UP to 4 (~10ms).
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bcrypt_hash',
      inputs: { password: 'p', cost: -100 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.cost).toBe(4);
    expect(result.outputs.rounds).toBe(16);
  });

  it('missing password → VALIDATION_FAILED', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bcrypt_hash',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('BcryptHashPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).bcrypt_hash as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'password_label',
      'password_placeholder',
      'password_help',
      'cost_label',
      'cost_help',
      'run_cta',
      'hashing_cta',
      'hash_label',
      'salt_label',
      'cost_chip',
      'rounds_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
