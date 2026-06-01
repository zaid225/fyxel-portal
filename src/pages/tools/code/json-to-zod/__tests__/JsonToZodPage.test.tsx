// Smoke tests for JsonToZodPage (TOOL-code.json_to_zod).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonToZodPage from '@/pages/tools/code/json-to-zod/JsonToZodPage';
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
  id: 'cat_code',
  slug: 'code',
  name: 'Code & Dev Tools',
  icon: 'Code2',
  description: 'Code tools.',
  sort_order: 40,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'code.json_to_zod',
  slug: 'json-to-zod',
  category_id: 'cat_code',
  name: 'JSON to Zod Schema',
  description_md: 'JSON to Zod.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 71,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/json-to-zod']}>
        <JsonToZodPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonToZodPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.json_to_zod']).toBeDefined();
    expect(getShippedToolPage('code.json_to_zod')).toBeDefined();
    expect(findShippedToolFallback('code', 'json-to-zod')).not.toBeNull();
    expect(findShippedToolFallback('code', 'json-to-typescript')).not.toBeNull();
  });
});

describe('JsonToZodPage — render + happy path', () => {
  it('emits a Zod schema with the z import header', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('json-to-zod-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('json-to-zod-json')) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '{"id":1,"name":"Alice"}' } });
    await user.click(screen.getByTestId('json-to-zod-run'));

    const out = await screen.findByTestId('json-to-zod-output');
    expect(out.textContent).toContain("import { z } from 'zod'");
    expect(out.textContent).toContain('RootSchema');
    expect(out.textContent).toContain('z.string()');
    expect(out.textContent).toContain('z.number().int()');
  });
});

describe('JsonToZodPage — runner contracts (direct)', () => {
  it('emits z.array(z.string()) for an array of strings', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.json_to_zod',
      inputs: { json: '{"tags":["a","b","c"]}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('z.array(z.string())');
  });

  it('emits z.boolean() and z.null() for primitive fields', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.json_to_zod',
      inputs: { json: '{"active":true,"deletedAt":null}' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('z.boolean()');
    expect(result.outputs.code as string).toContain('z.null()');
  });

  it('invalid JSON → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.json_to_zod',
      inputs: { json: 'not json' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonToZodPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).json_to_zod as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'json_label',
      'json_placeholder',
      'json_help',
      'root_label',
      'root_help',
      'run_cta',
      'code_aria',
      'download_cta',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
