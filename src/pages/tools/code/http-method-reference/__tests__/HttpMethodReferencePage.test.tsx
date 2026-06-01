// Smoke tests for HttpMethodReferencePage (TOOL-code.http_method_reference).
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HttpMethodReferencePage from '@/pages/tools/code/http-method-reference/HttpMethodReferencePage';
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
  id: 'code.http_method_reference',
  slug: 'http-method-reference',
  category_id: 'cat_code',
  name: 'HTTP Method Reference',
  description_md: 'HTTP methods.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 61,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/http-method-reference']}>
        <HttpMethodReferencePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('HttpMethodReferencePage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.http_method_reference']).toBeDefined();
    expect(getShippedToolPage('code.http_method_reference')).toBeDefined();
    expect(findShippedToolFallback('code', 'http-method-reference')).not.toBeNull();
    expect(findShippedToolFallback('code', 'http-status-reference')).not.toBeNull();
  });
});

describe('HttpMethodReferencePage — render + lookup', () => {
  it('auto-loads the full method table', async () => {
    renderPage();
    await waitFor(
      () => expect(screen.getByTestId('http-method-table')).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByTestId('http-method-row-GET')).toBeInTheDocument();
    expect(screen.getByTestId('http-method-row-POST')).toBeInTheDocument();
    // GET is safe + idempotent + cacheable.
    expect(screen.getByTestId('http-method-GET-safe').getAttribute('data-pass')).toBe('true');
    expect(screen.getByTestId('http-method-GET-idempotent').getAttribute('data-pass')).toBe('true');
    // POST is not safe, not idempotent.
    expect(screen.getByTestId('http-method-POST-safe').getAttribute('data-pass')).toBe('false');
    expect(screen.getByTestId('http-method-POST-idempotent').getAttribute('data-pass')).toBe('false');
  });

  it('looking up POST shows the focused detail card', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(
      () => expect(screen.getByTestId('http-method-table')).toBeInTheDocument(),
      { timeout: 4000 },
    );

    const input = screen.getByTestId('http-method-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'POST' } });
    await user.click(screen.getByTestId('http-method-search'));

    await waitFor(
      () => expect(screen.getByTestId('http-method-detail')).toBeInTheDocument(),
      { timeout: 4000 },
    );
    expect(screen.getByTestId('http-method-detail-name').textContent).toBe('POST');
    expect(screen.getByTestId('http-method-detail-safe').getAttribute('data-value')).toBe('false');
    expect(screen.getByTestId('http-method-detail-idempotent').getAttribute('data-value')).toBe('false');
  });

  it('looking up an unknown method shows the error alert', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(
      () => expect(screen.getByTestId('http-method-table')).toBeInTheDocument(),
      { timeout: 4000 },
    );

    const input = screen.getByTestId('http-method-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'YEET' } });
    await user.click(screen.getByTestId('http-method-search'));

    await waitFor(
      () => expect(screen.getByTestId('http-method-error')).toBeInTheDocument(),
      { timeout: 4000 },
    );
  });
});

describe('HttpMethodReferencePage — runner contracts (direct)', () => {
  it('GET is safe + idempotent + cacheable', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.http_method_reference',
      inputs: { method: 'GET' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.method).toBe('GET');
    expect(result.outputs.safe).toBe(true);
    expect(result.outputs.idempotent).toBe(true);
    expect(result.outputs.cacheable).toBe(true);
  });

  it('PUT is idempotent but not safe (state-mutating)', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.http_method_reference',
      inputs: { method: 'put' }, // lowercase — runner uppercases
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.method).toBe('PUT');
    expect(result.outputs.safe).toBe(false);
    expect(result.outputs.idempotent).toBe(true);
  });

  it('unknown method → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.http_method_reference',
      inputs: { method: 'YEET' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('HttpMethodReferencePage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).http_method_reference as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'lookup_heading',
      'method_label',
      'method_placeholder',
      'method_help',
      'lookup_cta',
      'not_found_title',
      'table_heading',
      'col_method',
      'col_description',
      'safe_label',
      'idempotent_label',
      'cacheable_label',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
