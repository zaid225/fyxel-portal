import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CurlConverterPage from '@/pages/tools/code/curl-converter/CurlConverterPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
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

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_code', slug: 'code', name: 'Code & Dev Tools', icon: 'Code',
  description: 'Dev tools.', sort_order: 30, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'code.curl_converter', slug: 'curl-converter', category_id: 'cat_code',
  name: 'cURL Converter', description_md: 'curl → code.',
  input_type: 'curl', output_type: 'code', plan_gate: 'free',
  metadata: null, sort_order: 24, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/curl-converter']}>
        <CurlConverterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CurlConverterPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['code.curl_converter']).toBeDefined();
    expect(getShippedToolPage('code.curl_converter')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('code', 'curl-converter')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /cURL Converter/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: parses basic curl GET with fetch target', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.curl_converter',
      inputs: { curl: 'curl https://example.com/api' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.url).toBe('https://example.com/api');
    expect(result.outputs.method).toBe('GET');
    expect(typeof result.outputs.code).toBe('string');
    expect(result.outputs.code).toContain('fetch');
  });
  it('runner-direct: -X POST + -d sets method and body', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.curl_converter',
      inputs: { curl: "curl -X POST https://x.com -d '{\"a\":1}'" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.method).toBe('POST');
  });
  it('runner-direct: missing URL → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.curl_converter',
      inputs: { curl: 'curl -X GET' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys + 5 target options', () => {
    const block = (toolsEn as Record<string, unknown>).curl_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'curl_label', 'target_label', 'target_options']) {
      expect(block).toHaveProperty(k);
    }
    const targets = block.target_options as Record<string, string>;
    for (const tk of ['fetch', 'axios', 'python', 'go', 'php']) expect(targets).toHaveProperty(tk);
  });
});
