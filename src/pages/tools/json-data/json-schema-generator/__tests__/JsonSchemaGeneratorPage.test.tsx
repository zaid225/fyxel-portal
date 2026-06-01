// Smoke tests for JsonSchemaGeneratorPage (TOOL-json_data.json_schema_generator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonSchemaGeneratorPage from '@/pages/tools/json-data/json-schema-generator/JsonSchemaGeneratorPage';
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
  id: 'cat_json_data',
  slug: 'json-data',
  name: 'JSON & Data Tools',
  icon: 'FileJson',
  description: 'JSON tools.',
  sort_order: 20,
  is_active: true,
  metadata: null,
  tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'json_data.json_schema_generator',
  slug: 'json-schema-generator',
  category_id: 'cat_json_data',
  name: 'JSON Schema Generator',
  description_md: 'Schema generator.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 60,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-schema-generator']}>
        <JsonSchemaGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonSchemaGeneratorPage — registry', () => {
  it('is registered + fallback resolves', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_schema_generator']).toBeDefined();
    expect(getShippedToolPage('json_data.json_schema_generator')).toBeDefined();
    expect(findShippedToolFallback('json-data', 'json-schema-generator')).not.toBeNull();
  });
});

describe('JsonSchemaGeneratorPage — render + happy path', () => {
  it('infers types from a simple object', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('json-schema-output-placeholder')).toBeInTheDocument();

    fireEvent.change(
      (await screen.findByTestId('json-schema-json')) as HTMLTextAreaElement,
      { target: { value: '{"name":"Alice","age":30,"active":true}' } },
    );
    await user.click(screen.getByTestId('json-schema-run'));

    const out = await screen.findByTestId('json-schema-output');
    expect(out.textContent).toContain('$schema');
    expect(out.textContent).toContain('draft-07');
    expect(out.textContent).toContain('"type": "object"');
    expect(out.textContent).toContain('"type": "string"');
    // Runner emits "integer" for whole numbers (more specific than "number").
    expect(out.textContent).toContain('"type": "integer"');
    expect(out.textContent).toContain('"type": "boolean"');
  });
});

describe('JsonSchemaGeneratorPage — runner contracts (direct)', () => {
  it('schema_version=2020-12 emits the right $schema URL', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_schema_generator',
      inputs: { json: '{"x":1}', schema_version: '2020-12' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.text as string).toContain('2020-12');
  });

  it('array root emits type=array + items schema', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_schema_generator',
      inputs: { json: '[1, 2, 3]' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const text = result.outputs.text as string;
    expect(text).toContain('"type": "array"');
    expect(text).toContain('"items"');
  });

  it('invalid JSON → VALIDATION_FAILED', async () => {
    const { jsonDataRunner } = await import('@/lib/runners/json_data-runner');
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_schema_generator',
      inputs: { json: '{bad' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonSchemaGeneratorPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).json_schema_generator as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'json_label',
      'json_placeholder',
      'version_label',
      'required_label',
      'required_help',
      'enums_label',
      'enums_help',
      'run_cta',
      'download_cta',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const vOpts = b.version_options as Record<string, unknown>;
    expect(typeof vOpts['draft-07']).toBe('string');
    expect(typeof vOpts['2019-09']).toBe('string');
    expect(typeof vOpts['2020-12']).toBe('string');
  });
});
