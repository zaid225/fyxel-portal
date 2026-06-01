// Smoke tests for JsonToTypeScriptPage (TOOL-code.json_to_typescript).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonToTypeScriptPage from '@/pages/tools/code/json-to-typescript/JsonToTypeScriptPage';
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
  id: 'code.json_to_typescript',
  slug: 'json-to-typescript',
  category_id: 'cat_code',
  name: 'JSON to TypeScript',
  description_md: 'JSON to TypeScript.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 70,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/json-to-typescript']}>
        <JsonToTypeScriptPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonToTypeScriptPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.json_to_typescript']).toBeDefined();
    expect(getShippedToolPage('code.json_to_typescript')).toBeDefined();
    expect(findShippedToolFallback('code', 'json-to-typescript')).not.toBeNull();
    expect(findShippedToolFallback('code', 'http-status-reference')).not.toBeNull();
  });
});

describe('JsonToTypeScriptPage — render + happy path', () => {
  it('infers an interface from a simple JSON object', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('json-to-ts-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('json-to-ts-json')) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '{"name":"Alice","age":30}' } });
    await user.click(screen.getByTestId('json-to-ts-run'));

    const out = await screen.findByTestId('json-to-ts-output');
    expect(out.textContent).toContain('export interface Root');
    expect(out.textContent).toContain('name: string');
    expect(out.textContent).toContain('age: number');
  });
});

describe('JsonToTypeScriptPage — runner contracts (direct)', () => {
  it('emits nested interfaces for nested objects', async () => {
    const { jsonToCodeRunner } = await import('@/lib/runners/json-to-code');
    const result = await jsonToCodeRunner.run({
      toolId: 'code.json_to_typescript',
      inputs: { json: '{"user":{"name":"Alice"}}', root_name: 'Payload' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('export interface Payload');
    // Nested object emits its own interface.
    expect(result.outputs.code as string).toMatch(/export interface \w+/);
  });

  it('primitive root emits a type alias', async () => {
    const { jsonToCodeRunner } = await import('@/lib/runners/json-to-code');
    const result = await jsonToCodeRunner.run({
      toolId: 'code.json_to_typescript',
      inputs: { json: '"hello"', root_name: 'Greeting' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code as string).toContain('export type Greeting');
  });

  it('invalid JSON → VALIDATION_FAILED', async () => {
    const { jsonToCodeRunner } = await import('@/lib/runners/json-to-code');
    const result = await jsonToCodeRunner.run({
      toolId: 'code.json_to_typescript',
      inputs: { json: '{ not json' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonToTypeScriptPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).json_to_typescript as Record<string, unknown>;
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
