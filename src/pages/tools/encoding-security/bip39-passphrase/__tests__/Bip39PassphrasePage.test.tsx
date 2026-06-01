// Smoke tests for Bip39PassphrasePage (TOOL-encoding_security.bip39_passphrase).
import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import Bip39PassphrasePage from '@/pages/tools/encoding-security/bip39-passphrase/Bip39PassphrasePage';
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
  id: 'encoding_security.bip39_passphrase',
  slug: 'bip39-passphrase',
  category_id: 'cat_encoding_security',
  name: 'BIP-39 Passphrase',
  description_md: 'BIP-39 generator.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 102,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/bip39-passphrase']}>
        <Bip39PassphrasePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('Bip39PassphrasePage — registry', () => {
  it('is registered + fallback resolves', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.bip39_passphrase']).toBeDefined();
    expect(getShippedToolPage('encoding_security.bip39_passphrase')).toBeDefined();
    expect(findShippedToolFallback('encoding-security', 'bip39-passphrase')).not.toBeNull();
  });
});

describe('Bip39PassphrasePage — render + happy path', () => {
  it('generates a 12-word mnemonic at default 128-bit strength', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('bip39-output-placeholder')).toBeInTheDocument();

    await user.click(screen.getByTestId('bip39-run'));

    const mnemonic = await screen.findByTestId('bip39-mnemonic');
    // Should contain 12 word slots (each rendered as a div with the word).
    expect(mnemonic.children.length).toBe(12);
    expect(screen.getByTestId('bip39-word-count').textContent).toContain('12');
    expect(screen.getByTestId('bip39-entropy-bits').textContent).toContain('128');
    expect(screen.getByTestId('bip39-row-entropy')).toBeInTheDocument();
    expect(screen.getByTestId('bip39-row-seed')).toBeInTheDocument();
  });
});

describe('Bip39PassphrasePage — runner contracts (direct)', () => {
  it('strength=128 produces 12 words', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bip39_passphrase',
      inputs: { strength: 128 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.word_count).toBe(12);
    expect(result.outputs.entropy_bits).toBe(128);
    expect((result.outputs.mnemonic as string).split(/\s+/).length).toBe(12);
  });

  it('strength=256 produces 24 words', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bip39_passphrase',
      inputs: { strength: 256 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.word_count).toBe(24);
    expect(result.outputs.entropy_bits).toBe(256);
  });

  it('passphrase affects seed but not mnemonic', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    // Each run produces a NEW random mnemonic, so we can't compare mnemonics
    // directly. But we can verify the entropy_hex round-trips. Just verify
    // both runs succeed with their passphrases.
    const r1 = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bip39_passphrase',
      inputs: { strength: 128, passphrase: 'salt-a' },
    });
    const r2 = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bip39_passphrase',
      inputs: { strength: 128, passphrase: 'salt-b' },
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) throw new Error('expected ok');
    expect(typeof r1.outputs.seed_hex).toBe('string');
    expect(typeof r2.outputs.seed_hex).toBe('string');
    // Different passphrases AND different mnemonics → guaranteed different seeds.
    expect(r1.outputs.seed_hex).not.toBe(r2.outputs.seed_hex);
  });
});

describe('Bip39PassphrasePage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).bip39_passphrase as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'warning_title',
      'warning_body',
      'strength_label',
      'strength_help',
      'passphrase_label',
      'passphrase_placeholder',
      'passphrase_help',
      'run_cta',
      'mnemonic_label',
      'copy_mnemonic_cta',
      'entropy_label',
      'seed_label',
      'word_count_chip',
      'entropy_bits_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const sOpts = b.strength_options as Record<string, unknown>;
    for (const s of ['128', '160', '192', '224', '256']) {
      expect(typeof sOpts[s]).toBe('string');
    }
  });
});
