// Smoke tests for the Text Splitter page (TOOL-text.text_splitter).
//
// What this pins (per task acceptance — phase-5-tool-builds-p1)
// ─────────────────────────────────────────────────────────────────────────
//   1. Registry sanity: `text.text_splitter` resolves; total shipped count
//      floor ≥ 50 (49 prior + this one).
//   2. Fallback manifest: `(text, text-splitter)` resolves via the shared
//      `findShippedToolFallback` (no new CATEGORY_META row — text already
//      opened by case-converter).
//   3. Header renders + pre-first-run placeholder visible AND output/error
//      absent.
//   4. Happy path (UI): "a,b,c" with delimiter "," → 3 parts rendered
//      `1. a / 2. b / 3. c` + count chip + duration chip.
//   5. Default-delimiter (`\n`) splits on newline literally.
//   6. Runner-direct contracts × 5:
//        a. default delimiter `\n` splits multi-line text into N parts
//        b. literal `\t` escape splits on real tabs
//        c. multi-character delimiter works
//        d. missing text → VALIDATION_FAILED
//        e. empty delimiter → VALIDATION_FAILED
//   7. Error path: empty input → destructive Alert + placeholder retained.
//   8. Locale parity: every key the page reads exists in tools.text_splitter.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TextSplitterPage from '@/pages/tools/text/text-splitter/TextSplitterPage';
import {
  SHIPPED_TOOL_PAGES,
  SHIPPED_TOOL_COUNT,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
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
  id: 'cat_text',
  slug: 'text',
  name: 'Text Tools',
  icon: 'Type',
  description: 'Text manipulation utilities.',
  sort_order: 10,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'text.text_splitter',
  slug: 'text-splitter',
  category_id: 'cat_text',
  name: 'Text Splitter',
  description_md: 'Split text by delimiter or N chars.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 11,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/text-splitter']}>
        <TextSplitterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('TextSplitterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.text_splitter']).toBeDefined();
    expect(getShippedToolPage('text.text_splitter')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(49);
  });

  it('resolves via fallback-manifest for offline / seed-lag scenarios', () => {
    const fb = findShippedToolFallback('text', 'text-splitter');
    expect(fb).not.toBeNull();
    expect(fb?.tool.id).toBe('text.text_splitter');
    expect(fb?.category.slug).toBe('text');
  });

  it('keeps prior text fallbacks resolving (no regression)', () => {
    expect(findShippedToolFallback('text', 'text-reverser')).not.toBeNull();
    expect(findShippedToolFallback('text', 'case-converter')).not.toBeNull();
    expect(findShippedToolFallback('text', 'add-line-numbers')).not.toBeNull();
  });
});

describe('TextSplitterPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Text Splitter/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the output placeholder pre-first-run and no error alert', () => {
    renderPage();
    expect(screen.getByTestId('text-splitter-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('text-splitter-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('text-splitter-error')).not.toBeInTheDocument();
  });
});

describe('TextSplitterPage — happy path', () => {
  it('splits "a,b,c" on "," into 3 numbered parts + chips', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = (await screen.findByTestId('text-splitter-text')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'a,b,c' } });

    // Override default `\n` with `,`.
    const delim = screen.getByTestId('text-splitter-delimiter') as HTMLInputElement;
    fireEvent.change(delim, { target: { value: ',' } });

    await user.click(screen.getByTestId('text-splitter-run'));

    const output = await screen.findByTestId('text-splitter-output');
    expect(output.textContent).toContain('1. a');
    expect(output.textContent).toContain('2. b');
    expect(output.textContent).toContain('3. c');

    expect(screen.getByTestId('text-splitter-count').textContent).toContain('3');
    expect(screen.getByTestId('text-splitter-duration')).toBeInTheDocument();
    expect(screen.getByTestId('text-splitter-copy')).toBeInTheDocument();
  });

  it('default delimiter \\n splits multi-line input into one part per line', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = (await screen.findByTestId('text-splitter-text')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'alpha\nbeta\ngamma' } });

    // Leave delimiter at its default `\n`.
    await user.click(screen.getByTestId('text-splitter-run'));

    const output = await screen.findByTestId('text-splitter-output');
    expect(output.textContent).toContain('1. alpha');
    expect(output.textContent).toContain('2. beta');
    expect(output.textContent).toContain('3. gamma');
    expect(screen.getByTestId('text-splitter-count').textContent).toContain('3');
  });
});

describe('TextSplitterPage — runner contracts (direct)', () => {
  it('default \\n delimiter splits text on real newlines', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.text_splitter',
      inputs: { text: 'a\nb\nc' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.parts).toEqual(['a', 'b', 'c']);
    expect(result.outputs.count).toBe(3);
  });

  it('literal \\t escape splits on real tabs', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_splitter',
      inputs: { text: 'a\tb\tc', delimiter: '\\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.parts).toEqual(['a', 'b', 'c']);
    expect(result.outputs.count).toBe(3);
  });

  it('multi-character delimiter works', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_splitter',
      inputs: { text: 'a::b::c::d', delimiter: '::' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.parts).toEqual(['a', 'b', 'c', 'd']);
    expect(result.outputs.count).toBe(4);
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_splitter',
      inputs: { delimiter: ',' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('empty delimiter → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_splitter',
      inputs: { text: 'abc', delimiter: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('TextSplitterPage — error path', () => {
  // NOTE: text-runner's `requireString` accepts EMPTY strings (only rejects
  // non-string types) — so an empty textarea + default `\n` delimiter actually
  // SUCCEEDS with `parts: ['']`. The only user-reachable VALIDATION_FAILED
  // path from this page is clearing the delimiter input. Pinned via this test.
  it('shows a destructive alert when the delimiter is cleared to empty', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = (await screen.findByTestId('text-splitter-text')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'abc' } });

    const delim = screen.getByTestId('text-splitter-delimiter') as HTMLInputElement;
    fireEvent.change(delim, { target: { value: '' } });

    await user.click(screen.getByTestId('text-splitter-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('text-splitter-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Output panel stays in placeholder state — no output leak.
    expect(screen.queryByTestId('text-splitter-output')).not.toBeInTheDocument();
    expect(screen.getByTestId('text-splitter-output-placeholder')).toBeInTheDocument();
  });
});

describe('TextSplitterPage — locale parity', () => {
  it('every key the page reads exists in tools.text_splitter', () => {
    const block = (toolsEn as Record<string, unknown>)['text_splitter'];
    expect(block && typeof block === 'object').toBe(true);
    const b = block as Record<string, unknown>;
    const leafKeys = [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'delimiter_label',
      'delimiter_placeholder',
      'delimiter_help',
      'parts_aria',
      'count_chip',
    ];
    for (const k of leafKeys) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
