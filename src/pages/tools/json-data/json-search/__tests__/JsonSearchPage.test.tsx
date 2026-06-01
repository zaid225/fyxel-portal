// Smoke tests for the JSON Search page (TOOL-json_data.json_search).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonSearchPage from '@/pages/tools/json-data/json-search/JsonSearchPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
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
  description: 'JSON, CSV, YAML, and structured-data utilities.',
  sort_order: 20,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'json_data.json_search',
  slug: 'json-search',
  category_id: 'cat_json_data',
  name: 'JSON Search',
  description_md: 'Search nested JSON.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 20,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/json-data/json-search']}>
        <JsonSearchPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonSearchPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_search']).toBeDefined();
    expect(getShippedToolPage('json_data.json_search')).toBeDefined();
  });
});

describe('JsonSearchPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /JSON Search/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('finds matches by value and renders the results table', async () => {
    const user = userEvent.setup();
    renderPage();

    const jsonInput = await screen.findByTestId('json-search-json') as HTMLTextAreaElement;
    fireEvent.change(jsonInput, {
      target: { value: '{"users":[{"id":1,"name":"Ada"},{"id":2,"name":"Linus"}]}' },
    });
    fireEvent.change(screen.getByTestId('json-search-query') as HTMLInputElement, {
      target: { value: 'Ada' },
    });

    await user.click(screen.getByTestId('json-search-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-search-count')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId('json-search-matches')).toBeInTheDocument();
    expect(screen.getByTestId('json-search-row-0')).toBeInTheDocument();
  });

  it('shows the empty-state when no matches are found', async () => {
    const user = userEvent.setup();
    renderPage();

    const jsonInput = await screen.findByTestId('json-search-json') as HTMLTextAreaElement;
    fireEvent.change(jsonInput, { target: { value: '{"a": 1}' } });
    fireEvent.change(screen.getByTestId('json-search-query') as HTMLInputElement, {
      target: { value: 'no_such_thing' },
    });

    await user.click(screen.getByTestId('json-search-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-search-empty')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
  });
});

describe('JsonSearchPage — runner contract', () => {
  it('returns matches with path + matched fields', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_search',
      inputs: { json: '{"a":1,"b":{"c":"hello"}}', query: 'hello', search_in: 'value' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(Array.isArray(result.outputs.matches)).toBe(true);
    expect(typeof result.outputs.count).toBe('number');
  });

  it('VALIDATION_FAILED on empty query', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_search',
      inputs: { json: '{"a":1}', query: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonSearchPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).json_search as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'json_label', 'json_placeholder',
      'query_label', 'query_placeholder', 'search_in_label', 'search_in_options',
      'case_label', 'regex_label', 'run_cta', 'count_chip', 'no_matches',
      'matched_col', 'path_col', 'value_col', 'matched_key', 'matched_value',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
