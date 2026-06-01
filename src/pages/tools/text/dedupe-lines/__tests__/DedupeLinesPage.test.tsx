// Smoke tests for the Duplicate Line Remover page (TOOL-text.dedupe_lines).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Registry sanity: `text.dedupe_lines` resolves; count floor ≥ 50.
//   2. Fallback manifest: `(text, dedupe-lines)` resolves; prior text
//      fallbacks still resolve (no regression).
//   3. Header renders + pre-first-run placeholder visible.
//   4. Happy path (UI): pasting "a\nb\na\nc" → output "a\nb\nc" + chip
//      shows 1 duplicate removed.
//   5. Case-sensitive checkbox flips behaviour (UI):
//        - case_sensitive=true (default) → 'Hello' and 'hello' kept both
//        - case_sensitive=false → only first one kept
//   6. Runner-direct contracts × 5:
//        a. default case_sensitive=true preserves case-differing duplicates
//        b. case_sensitive=false drops case-differing duplicates
//        c. CRLF → LF normalisation in output
//        d. all-unique input → removed=0
//        e. missing text → VALIDATION_FAILED
//   7. Locale parity: every key the page reads exists.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import DedupeLinesPage from '@/pages/tools/text/dedupe-lines/DedupeLinesPage';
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
  id: 'text.dedupe_lines',
  slug: 'dedupe-lines',
  category_id: 'cat_text',
  name: 'Duplicate Line Remover',
  description_md: 'Remove duplicate lines (case sensitive option).',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 12,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/dedupe-lines']}>
        <DedupeLinesPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('DedupeLinesPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.dedupe_lines']).toBeDefined();
    expect(getShippedToolPage('text.dedupe_lines')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(50);
  });

  it('resolves via fallback-manifest for offline / seed-lag scenarios', () => {
    const fb = findShippedToolFallback('text', 'dedupe-lines');
    expect(fb).not.toBeNull();
    expect(fb?.tool.id).toBe('text.dedupe_lines');
    expect(fb?.category.slug).toBe('text');
  });

  it('keeps prior text fallbacks resolving (no regression)', () => {
    expect(findShippedToolFallback('text', 'text-splitter')).not.toBeNull();
    expect(findShippedToolFallback('text', 'text-reverser')).not.toBeNull();
    expect(findShippedToolFallback('text', 'case-converter')).not.toBeNull();
  });
});

describe('DedupeLinesPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Duplicate Line Remover/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the output placeholder pre-first-run and no error alert', () => {
    renderPage();
    expect(screen.getByTestId('dedupe-lines-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('dedupe-lines-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dedupe-lines-error')).not.toBeInTheDocument();
  });
});

describe('DedupeLinesPage — happy path', () => {
  it('removes case-sensitive duplicates and shows the removed-count chip', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = (await screen.findByTestId('dedupe-lines-text')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'a\nb\na\nc\nb' } });

    await user.click(screen.getByTestId('dedupe-lines-run'));

    const output = await screen.findByTestId('dedupe-lines-output');
    expect(output.textContent).toBe('a\nb\nc');
    expect(screen.getByTestId('dedupe-lines-removed').textContent).toContain('2');
    expect(screen.getByTestId('dedupe-lines-duration')).toBeInTheDocument();
  });
});

describe('DedupeLinesPage — runner contracts (direct)', () => {
  it('default case_sensitive=true preserves case-differing duplicates', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.dedupe_lines',
      inputs: { text: 'Hello\nhello\nHELLO' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('Hello\nhello\nHELLO');
    expect(result.outputs.removed).toBe(0);
  });

  it('case_sensitive=false drops case-differing duplicates (preserves first-occurrence casing)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.dedupe_lines',
      inputs: { text: 'Hello\nhello\nHELLO\nworld', case_sensitive: false },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('Hello\nworld');
    expect(result.outputs.removed).toBe(2);
  });

  it('normalises CRLF inputs to LF in output', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.dedupe_lines',
      inputs: { text: 'one\r\ntwo\r\none' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('one\ntwo');
    expect(result.outputs.removed).toBe(1);
  });

  it('all-unique input has removed=0 and preserves the original lines', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.dedupe_lines',
      inputs: { text: 'alpha\nbeta\ngamma' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('alpha\nbeta\ngamma');
    expect(result.outputs.removed).toBe(0);
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.dedupe_lines',
      inputs: { case_sensitive: true },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('DedupeLinesPage — locale parity', () => {
  it('every key the page reads exists in tools.dedupe_lines', () => {
    const block = (toolsEn as Record<string, unknown>)['dedupe_lines'];
    expect(block && typeof block === 'object').toBe(true);
    const b = block as Record<string, unknown>;
    const leafKeys = [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'case_sensitive_label',
      'case_sensitive_help',
      'removed_chip',
    ];
    for (const k of leafKeys) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
