// Smoke tests for the JSON Table Viewer page (TOOL-json_data.json_table_viewer).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import JsonTableViewerPage from '@/pages/tools/json-data/json-table-viewer/JsonTableViewerPage';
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
  id: 'json_data.json_table_viewer',
  slug: 'json-table-viewer',
  category_id: 'cat_json_data',
  name: 'JSON Table Viewer',
  description_md: 'Render JSON array as table.',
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
      <MemoryRouter initialEntries={['/tools/json-data/json-table-viewer']}>
        <JsonTableViewerPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('JsonTableViewerPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['json_data.json_table_viewer']).toBeDefined();
    expect(getShippedToolPage('json_data.json_table_viewer')).toBeDefined();
  });
});

describe('JsonTableViewerPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /JSON Table Viewer/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('renders a table for a JSON array of objects', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByTestId('json-table-viewer-json') as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: { value: '[{"id":1,"name":"Ada"},{"id":2,"name":"Linus"}]' },
    });

    await user.click(screen.getByTestId('json-table-viewer-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-table-viewer-table')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    expect(screen.getByTestId('json-table-rows-chip')).toBeInTheDocument();
    expect(screen.getByTestId('json-table-cols-chip')).toBeInTheDocument();
    expect(screen.getByTestId('json-table-row-0')).toBeInTheDocument();
    expect(screen.getByTestId('json-table-row-1')).toBeInTheDocument();
  });

  it('shows the empty-state for an empty array', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = await screen.findByTestId('json-table-viewer-json') as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: '[]' } });
    await user.click(screen.getByTestId('json-table-viewer-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('json-table-viewer-empty')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
  });
});

describe('JsonTableViewerPage — runner contract', () => {
  it('returns rows + columns + row_count for valid array', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_table_viewer',
      inputs: { json: '[{"a":1},{"a":2,"b":3}]' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(Array.isArray(result.outputs.rows)).toBe(true);
    expect(Array.isArray(result.outputs.columns)).toBe(true);
    expect(result.outputs.row_count).toBe(2);
  });

  it('VALIDATION_FAILED when input is not a top-level array', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('json_data-runner');
    const result = await runner!.run({
      toolId: 'json_data.json_table_viewer',
      inputs: { json: '{"not":"an array"}' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonTableViewerPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).json_table_viewer as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'json_label', 'json_placeholder', 'help', 'run_cta',
      'rows_chip', 'cols_chip', 'copy_tsv', 'tsv_copied', 'empty',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
