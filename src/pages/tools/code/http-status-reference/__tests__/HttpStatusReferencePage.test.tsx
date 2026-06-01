// Smoke tests for HttpStatusReferencePage (TOOL-code.http_status_reference).
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HttpStatusReferencePage from '@/pages/tools/code/http-status-reference/HttpStatusReferencePage';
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
  id: 'code.http_status_reference',
  slug: 'http-status-reference',
  category_id: 'cat_code',
  name: 'HTTP Status Code Reference',
  description_md: 'HTTP status codes.',
  input_type: 'text',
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
      <MemoryRouter initialEntries={['/tools/code/http-status-reference']}>
        <HttpStatusReferencePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('HttpStatusReferencePage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.http_status_reference']).toBeDefined();
    expect(getShippedToolPage('code.http_status_reference')).toBeDefined();
    expect(findShippedToolFallback('code', 'http-status-reference')).not.toBeNull();
    expect(findShippedToolFallback('code', 'html-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'chmod-calculator')).not.toBeNull();
  });
});

describe('HttpStatusReferencePage — render + auto-load + lookup', () => {
  it('auto-loads the full table on first paint', async () => {
    renderPage();
    await waitFor(
      () => expect(screen.getByTestId('http-status-table')).toBeInTheDocument(),
      { timeout: 4000 },
    );
    // 200 / 404 / 500 are always present in the canonical RFC list.
    expect(screen.getByTestId('http-status-row-200')).toBeInTheDocument();
    expect(screen.getByTestId('http-status-row-404')).toBeInTheDocument();
    expect(screen.getByTestId('http-status-row-500')).toBeInTheDocument();
  });

  it('looking up 404 shows the focused detail card', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(
      () => expect(screen.getByTestId('http-status-table')).toBeInTheDocument(),
      { timeout: 4000 },
    );

    const input = screen.getByTestId('http-status-code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '404' } });
    await user.click(screen.getByTestId('http-status-search'));

    await waitFor(
      () => expect(screen.getByTestId('http-status-detail')).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByTestId('http-status-detail-code').textContent).toBe('404');
    expect(screen.getByTestId('http-status-detail-category').textContent).toContain('4xx');
  });

  it('looking up an unknown code shows the error alert', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(
      () => expect(screen.getByTestId('http-status-table')).toBeInTheDocument(),
      { timeout: 4000 },
    );

    const input = screen.getByTestId('http-status-code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '999' } });
    await user.click(screen.getByTestId('http-status-search'));

    await waitFor(
      () => expect(screen.getByTestId('http-status-error')).toBeInTheDocument(),
      { timeout: 4000 },
    );
  });
});

describe('HttpStatusReferencePage — runner contracts (direct)', () => {
  it('empty inputs return the full statuses array', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.http_status_reference',
      inputs: {},
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const statuses = result.outputs.statuses as Array<Record<string, string>>;
    expect(Array.isArray(statuses)).toBe(true);
    expect(statuses.length).toBeGreaterThan(20);
    expect(statuses.find((s) => s.code === '200')).toBeDefined();
  });

  it('code=404 returns focused entry with category=4xx', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.http_status_reference',
      inputs: { code: '404' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.code).toBe('404');
    expect(result.outputs.category).toBe('4xx');
    expect(typeof result.outputs.name).toBe('string');
    expect(typeof result.outputs.description).toBe('string');
  });

  it('unknown code → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.http_status_reference',
      inputs: { code: '999' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('HttpStatusReferencePage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).http_status_reference as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'lookup_heading',
      'code_label',
      'code_placeholder',
      'code_help',
      'lookup_cta',
      'not_found_title',
      'table_heading',
      'col_code',
      'col_category',
      'col_name',
      'col_description',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
