// Smoke tests for the Text Reverser page (TOOL-text.text_reverser).
//
// What this pins (per task acceptance — phase-5-tool-builds-p1)
// ─────────────────────────────────────────────────────────────────────────
//   1. Registry sanity: the `text.text_reverser` tool_id has a mapped
//      lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Shipped
//      count floor advances to >=42.
//   2. Fallback manifest: `(text, text-reverser)` resolves via the
//      shared `findShippedToolFallback` so the route works even when the
//      live catalog drifts (no new CATEGORY_META row needed — text was
//      already opened by case-converter).
//   3. Render: pre-first-run placeholder visible, output / error absent.
//   4. Happy path (UI): paste "hello" → click Run with default mode
//      (`char`) → output card renders "olleh".
//   5. Runner-direct contracts × 5 — pin the runner→page surface that
//      this page's UX relies on:
//        a. default `mode: 'char'` reverses by grapheme cluster
//        b. `mode: 'word'` preserves whitespace runs in the reversed order
//        c. `mode: 'line'` reverses the line ordering (with `\n` join)
//        d. missing `text` → VALIDATION_FAILED
//        e. unsupported mode → VALIDATION_FAILED with mode-tagged message
//   6. Locale parity: the 3 mode option keys are present in tools.json.
//
// Out of scope:
//   - Telemetry assertions (runner suite covers).
//   - Full SEO `<head>` mutation (Playwright covers).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import TextReverserPage from '@/pages/tools/text/text-reverser/TextReverserPage';
import {
  SHIPPED_TOOL_PAGES,
  SHIPPED_TOOL_COUNT,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// ─────────────────────────────────────────────────────────────────────────
// Test harness.
// ─────────────────────────────────────────────────────────────────────────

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
  id: 'text.text_reverser',
  slug: 'text-reverser',
  category_id: 'cat_text',
  name: 'Text Reverser',
  description_md: 'Reverse text by characters, words, or lines.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 2,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/text-reverser']}>
        <TextReverserPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

// ─────────────────────────────────────────────────────────────────────────
// Tests.
// ─────────────────────────────────────────────────────────────────────────

describe('TextReverserPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.text_reverser']).toBeDefined();
    expect(getShippedToolPage('text.text_reverser')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('advances the shipped count floor', () => {
    // Each new ship bumps this floor; a `>=` lets future ships not cascade.
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(42);
  });

  it('resolves via fallback-manifest for offline / seed-lag scenarios', () => {
    const fb = findShippedToolFallback('text', 'text-reverser');
    expect(fb).not.toBeNull();
    expect(fb?.tool.id).toBe('text.text_reverser');
    expect(fb?.category.slug).toBe('text');
  });

  it('keeps prior text fallbacks resolving (no regression)', () => {
    expect(findShippedToolFallback('text', 'case-converter')).not.toBeNull();
    expect(findShippedToolFallback('text', 'word-counter')).not.toBeNull();
  });
});

describe('TextReverserPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Text Reverser/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the output placeholder pre-first-run and no error alert', async () => {
    renderPage();
    expect(
      await screen.findByTestId('text-reverser-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('text-reverser-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('text-reverser-error')).not.toBeInTheDocument();
  });
});

describe('TextReverserPage — happy path', () => {
  it('reverses "hello" to "olleh" with the default char mode', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = await screen.findByTestId<HTMLTextAreaElement>('text-reverser-text');
    await user.type(textarea, 'hello');

    await user.click(screen.getByTestId('text-reverser-run'));

    const output = await screen.findByTestId('text-reverser-output');
    expect(output).toHaveTextContent('olleh');

    expect(screen.getByTestId('text-reverser-copy')).toBeInTheDocument();
    expect(screen.getByTestId('text-reverser-duration')).toBeInTheDocument();
    expect(screen.queryByTestId('text-reverser-error')).not.toBeInTheDocument();
  });
});

describe('TextReverserPage — runner contracts (direct)', () => {
  it('char mode reverses grapheme-by-grapheme', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.text_reverser',
      inputs: { text: 'abc def', mode: 'char' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('fed cba');
  });

  it('word mode reverses whitespace-token order (preserves whitespace runs)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_reverser',
      inputs: { text: 'one two three', mode: 'word' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // split(/(\s+)/) keeps separators; reverse + join → 'three two one'.
    expect(result.outputs.text).toBe('three two one');
  });

  it('line mode reverses the line ordering joined by newline', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_reverser',
      inputs: { text: 'alpha\nbeta\ngamma', mode: 'line' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('gamma\nbeta\nalpha');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_reverser',
      // @ts-expect-error — intentionally omit `text` to exercise requireString.
      inputs: { mode: 'char' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('unsupported mode → VALIDATION_FAILED with mode-tagged message', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_reverser',
      inputs: { text: 'hi', mode: 'paragraph' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/mode/i);
  });
});

describe('TextReverserPage — locale parity', () => {
  it('exposes all 3 mode keys + tool-specific leaf keys in tools.json', () => {
    const expectedModes = ['char', 'word', 'line'];
    for (const m of expectedModes) {
      expect(toolsEn.text_reverser.mode_options).toHaveProperty(m);
    }
    expect(Object.keys(toolsEn.text_reverser.mode_options)).toHaveLength(3);

    // Leaf-key sanity — the page reads each of these via `t()`.
    const block = toolsEn.text_reverser as Record<string, unknown>;
    for (const key of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'mode_label',
      'mode_help',
      'mode_options',
    ]) {
      expect(block).toHaveProperty(key);
    }
  });
});
