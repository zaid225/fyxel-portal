// Smoke tests for UuidV5GeneratorPage (TOOL-encoding_security.uuid_v5_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import UuidV5GeneratorPage from '@/pages/tools/encoding-security/uuid-v5-generator/UuidV5GeneratorPage';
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
  id: 'encoding_security.uuid_v5_generator',
  slug: 'uuid-v5-generator',
  category_id: 'cat_encoding_security',
  name: 'UUID v5 Generator',
  description_md: 'UUID v5.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 101,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/uuid-v5-generator']}>
        <UuidV5GeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('UuidV5GeneratorPage — registry', () => {
  it('is registered + fallback resolves', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.uuid_v5_generator']).toBeDefined();
    expect(getShippedToolPage('encoding_security.uuid_v5_generator')).toBeDefined();
    expect(findShippedToolFallback('encoding-security', 'uuid-v5-generator')).not.toBeNull();
  });
});

describe('UuidV5GeneratorPage — render + happy path', () => {
  it('generates a v5 UUID for a URL name with the URL namespace', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('uuid-v5-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('uuid-v5-name')) as HTMLInputElement,
      { target: { value: 'https://nexvert.dev' } },
    );
    await user.click(screen.getByTestId('uuid-v5-run'));

    const row0 = await screen.findByTestId('uuid-v5-row-0');
    expect(row0.textContent).toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}/,
    );
  });
});

describe('UuidV5GeneratorPage — runner contracts (direct)', () => {
  it('deterministic: same name + namespace → same UUID across runs', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const r1 = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: { name: 'test', namespace: 'URL' },
    });
    const r2 = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: { name: 'test', namespace: 'URL' },
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) throw new Error('expected ok');
    expect(r1.outputs.uuid).toBe(r2.outputs.uuid);
  });

  it('different namespaces produce different UUIDs', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const rUrl = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: { name: 'foo', namespace: 'URL' },
    });
    const rDns = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: { name: 'foo', namespace: 'DNS' },
    });
    expect(rUrl.ok && rDns.ok).toBe(true);
    if (!rUrl.ok || !rDns.ok) throw new Error('expected ok');
    expect(rUrl.outputs.uuid).not.toBe(rDns.outputs.uuid);
  });

  it('count=3 emits 3 distinct UUIDs', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: { name: 'batch', count: 3 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const uuids = result.outputs.uuids as string[];
    expect(uuids.length).toBe(3);
    expect(new Set(uuids).size).toBe(3);
  });

  it('missing name → VALIDATION_FAILED', async () => {
    const { encodingSecurityRunner } = await import('@/lib/runners/encoding_security-runner');
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('UuidV5GeneratorPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).uuid_v5_generator as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'name_label',
      'name_placeholder',
      'name_help',
      'namespace_label',
      'namespace_help',
      'count_label',
      'count_help',
      'run_cta',
      'copy_all_cta',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const nsOpts = b.namespace_options as Record<string, unknown>;
    for (const ns of ['URL', 'DNS', 'OID', 'X500']) {
      expect(typeof nsOpts[ns]).toBe('string');
    }
  });
});
