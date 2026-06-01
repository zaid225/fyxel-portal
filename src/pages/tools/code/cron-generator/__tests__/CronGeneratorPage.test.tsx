import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CronGeneratorPage from '@/pages/tools/code/cron-generator/CronGeneratorPage';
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
  id: 'code.cron_generator', slug: 'cron-generator', category_id: 'cat_code',
  name: 'Cron Generator', description_md: 'Decode cron expressions.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 25, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/cron-generator']}>
        <CronGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('CronGeneratorPage', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['code.cron_generator']).toBeDefined();
    expect(getShippedToolPage('code.cron_generator')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('code', 'cron-generator')).not.toBeNull();
  });
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Cron/i, level: 1 })).toBeInTheDocument();
  });
  it('runner-direct: parses 5-field cron and returns description + fields', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.cron_generator',
      inputs: { expression: '*/15 * * * *' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const fields = result.outputs.fields as Record<string, string>;
    expect(fields.minute).toBe('*/15');
    expect(fields.hour).toBe('*');
    expect(typeof result.outputs.description).toBe('string');
  });
  it('runner-direct: wrong field count → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.cron_generator',
      inputs: { expression: '* * *' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('runner-direct: malformed field → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.cron_generator',
      inputs: { expression: 'oops * * * *' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
  it('exposes locale leaf keys + 5 field labels', () => {
    const block = (toolsEn as Record<string, unknown>).cron_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'expression_label', 'help', 'field_labels', 'copy_expression']) {
      expect(block).toHaveProperty(k);
    }
    const fields = block.field_labels as Record<string, string>;
    for (const fk of ['minute', 'hour', 'day_of_month', 'month', 'day_of_week']) {
      expect(fields).toHaveProperty(fk);
    }
  });
});
