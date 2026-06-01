// Smoke tests for the Text Repeater page (TOOL-text.text_repeater).
//
// What this pins (per task acceptance — phase-5-tool-builds-p1)
// ─────────────────────────────────────────────────────────────────────────
//   1. Registry sanity: the `text.text_repeater` tool_id has a mapped
//      lazy page so the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx` resolves it. Shipped
//      count floor advances to >=43.
//   2. Fallback manifest: `(text, text-repeater)` resolves via the
//      shared `findShippedToolFallback` so the route works even when the
//      live catalog drifts (no new CATEGORY_META row needed — text was
//      opened by case-converter; the prior text_reverser ship already
//      paid the per-row work).
//   3. Render: pre-first-run placeholder visible, output / error absent.
//   4. Happy path (UI): type "hi" with count=3, separator=" " → click Run
//      → output card renders "hi hi hi" (three copies separated by space).
//   5. Runner-direct contracts × 6 — pin the runner→page surface that
//      this page's UX relies on:
//        a. defaults (count=2, separator='\n') repeat once with newline
//        b. count=0 returns empty string (NOT VALIDATION_FAILED)
//        c. literal '\n' separator is reinterpreted as a newline byte
//        d. literal '\t' separator is reinterpreted as a tab byte
//        e. count over 10000 → VALIDATION_FAILED
//        f. missing `text` → VALIDATION_FAILED
//   6. Locale parity: tool-specific leaf keys are present in tools.json.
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

import TextRepeaterPage from '@/pages/tools/text/text-repeater/TextRepeaterPage';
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
  id: 'text.text_repeater',
  slug: 'text-repeater',
  category_id: 'cat_text',
  name: 'Text Repeater',
  description_md: 'Repeat text N times with separator.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 3,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/text-repeater']}>
        <TextRepeaterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('TextRepeaterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.text_repeater']).toBeDefined();
    expect(getShippedToolPage('text.text_repeater')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('advances the shipped count floor', () => {
    // Each new ship bumps this floor; a `>=` lets future ships not cascade.
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(43);
  });

  it('resolves via fallback-manifest for offline / seed-lag scenarios', () => {
    const fb = findShippedToolFallback('text', 'text-repeater');
    expect(fb).not.toBeNull();
    expect(fb?.tool.id).toBe('text.text_repeater');
    expect(fb?.category.slug).toBe('text');
  });

  it('keeps prior text fallbacks resolving (no regression)', () => {
    expect(findShippedToolFallback('text', 'case-converter')).not.toBeNull();
    expect(findShippedToolFallback('text', 'word-counter')).not.toBeNull();
    expect(findShippedToolFallback('text', 'text-reverser')).not.toBeNull();
  });
});

describe('TextRepeaterPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Text Repeater/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the output placeholder pre-first-run and no error alert', async () => {
    renderPage();
    expect(
      await screen.findByTestId('text-repeater-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('text-repeater-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('text-repeater-error')).not.toBeInTheDocument();
  });
});

describe('TextRepeaterPage — happy path', () => {
  it('produces "hi hi hi" for text=hi, count=3, separator=" "', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = await screen.findByTestId<HTMLTextAreaElement>('text-repeater-text');
    await user.type(textarea, 'hi');

    // Override default count (2 → 3) and separator ('\\n' → literal space).
    const countInput = screen.getByTestId<HTMLInputElement>('text-repeater-count');
    await user.clear(countInput);
    await user.type(countInput, '3');

    const sepInput = screen.getByTestId<HTMLInputElement>('text-repeater-separator');
    await user.clear(sepInput);
    await user.type(sepInput, ' ');

    await user.click(screen.getByTestId('text-repeater-run'));

    const output = await screen.findByTestId('text-repeater-output');
    expect(output).toHaveTextContent('hi hi hi');

    expect(screen.getByTestId('text-repeater-copy')).toBeInTheDocument();
    expect(screen.getByTestId('text-repeater-duration')).toBeInTheDocument();
    expect(screen.queryByTestId('text-repeater-error')).not.toBeInTheDocument();
  });
});

describe('TextRepeaterPage — runner contracts (direct)', () => {
  it('defaults to count=2 with newline separator', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.text_repeater',
      // count and separator omitted → asNumber(undefined, 2) and asString(undefined, '\n').
      inputs: { text: 'x' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('x\nx');
  });

  it('count=0 returns the empty string (NOT a validation failure)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_repeater',
      inputs: { text: 'anything', count: 0 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('');
  });

  it('literal "\\n" separator is rewritten to a newline byte', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_repeater',
      inputs: { text: 'A', count: 3, separator: '\\n' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('A\nA\nA');
  });

  it('literal "\\t" separator is rewritten to a tab byte', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_repeater',
      inputs: { text: 'col', count: 2, separator: '\\t' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('col\tcol');
  });

  it('count > 10000 → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_repeater',
      inputs: { text: 'x', count: 10_001 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/10000|count/i);
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.text_repeater',
      // @ts-expect-error — intentionally omit `text` to exercise requireString.
      inputs: { count: 3 },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('TextRepeaterPage — locale parity', () => {
  it('exposes tool-specific leaf keys in tools.json', () => {
    // Leaf-key sanity — the page reads each of these via `t()`.
    const block = (toolsEn as Record<string, unknown>).text_repeater as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const key of [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'count_label',
      'count_help',
      'separator_label',
      'separator_placeholder',
      'separator_help',
    ]) {
      expect(block).toHaveProperty(key);
    }
  });
});
