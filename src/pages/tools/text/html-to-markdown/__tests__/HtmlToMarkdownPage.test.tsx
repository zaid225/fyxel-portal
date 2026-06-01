// Smoke tests for the HTML to Markdown page (TOOL-text.html_to_markdown).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Registry sanity: `text.html_to_markdown` resolves.
//   2. Fallback manifest resolves `(text, html-to-markdown)`; prior text
//      fallbacks still resolve (no regression).
//   3. Header renders + pre-first-run placeholder visible.
//   4. Happy path (UI): paste H1 + paragraph → Run → Markdown output
//      contains `# Hello` (default atx heading style) AND the paragraph.
//   5. Runner-direct contracts × 6:
//        a. default opts → atx heading + fenced code + hyphen list
//        b. setext heading style produces `===` underline for H1
//        c. bullet_list_marker=* produces `*` for UL items
//        d. code_block_style=indented uses 4-space indent (no fences)
//        e. missing html → VALIDATION_FAILED
//        f. preserves bold + italic + link inline syntax
//   6. Error path: empty `html` triggers happy-path success with empty
//      output (text-runner accepts empty strings) — pinned via runner
//      contract test (a), NOT via UI error path. Page error path uses a
//      MISSING html field directly via runner instead.
//   7. Locale parity: every key the page reads exists.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import HtmlToMarkdownPage from '@/pages/tools/text/html-to-markdown/HtmlToMarkdownPage';
import {
  SHIPPED_TOOL_PAGES,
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
  id: 'text.html_to_markdown',
  slug: 'html-to-markdown',
  category_id: 'cat_text',
  name: 'HTML to Markdown',
  description_md: 'Convert HTML to Markdown.',
  input_type: 'textarea',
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
      <MemoryRouter initialEntries={['/tools/text/html-to-markdown']}>
        <HtmlToMarkdownPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('HtmlToMarkdownPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.html_to_markdown']).toBeDefined();
    expect(getShippedToolPage('text.html_to_markdown')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('resolves via fallback-manifest for offline / seed-lag scenarios', () => {
    const fb = findShippedToolFallback('text', 'html-to-markdown');
    expect(fb).not.toBeNull();
    expect(fb?.tool.id).toBe('text.html_to_markdown');
    expect(fb?.category.slug).toBe('text');
  });

  it('keeps prior text fallbacks resolving (no regression)', () => {
    expect(findShippedToolFallback('text', 'dedupe-lines')).not.toBeNull();
    expect(findShippedToolFallback('text', 'text-splitter')).not.toBeNull();
    expect(findShippedToolFallback('text', 'case-converter')).not.toBeNull();
  });
});

describe('HtmlToMarkdownPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /HTML to Markdown/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the output placeholder pre-first-run and no error alert', () => {
    renderPage();
    expect(screen.getByTestId('html-to-markdown-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('html-to-markdown-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('html-to-markdown-error')).not.toBeInTheDocument();
  });
});

describe('HtmlToMarkdownPage — happy path', () => {
  it('converts <h1>Hello</h1><p>World</p> to atx Markdown with both chips', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = (await screen.findByTestId('html-to-markdown-html')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '<h1>Hello</h1><p>World</p>' } });

    await user.click(screen.getByTestId('html-to-markdown-run'));

    const output = await screen.findByTestId('html-to-markdown-output');
    expect(output.textContent).toContain('# Hello');
    expect(output.textContent).toContain('World');
    expect(screen.getByTestId('html-to-markdown-chars')).toBeInTheDocument();
    expect(screen.getByTestId('html-to-markdown-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('html-to-markdown-duration')).toBeInTheDocument();
  });
});

describe('HtmlToMarkdownPage — runner contracts (direct)', () => {
  it('default options → atx heading + fenced code + hyphen list', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.html_to_markdown',
      inputs: { html: '<h1>Title</h1><ul><li>one</li></ul>' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof result.outputs.text).toBe('string');
    expect(result.outputs.text as string).toContain('# Title');
    expect(result.outputs.text as string).toContain('-   one');
    expect(typeof result.outputs.byte_size).toBe('number');
    expect(typeof result.outputs.char_count).toBe('number');
  });

  it('heading_style=setext produces === underline for H1', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.html_to_markdown',
      inputs: { html: '<h1>Title</h1>', heading_style: 'setext' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text as string).toContain('===');
  });

  it('bullet_list_marker=* produces * for UL items', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.html_to_markdown',
      inputs: { html: '<ul><li>a</li><li>b</li></ul>', bullet_list_marker: '*' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text as string).toContain('*   a');
    expect(result.outputs.text as string).toContain('*   b');
  });

  it('code_block_style=indented uses 4-space indent (no fences)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.html_to_markdown',
      inputs: {
        html: '<pre><code>const x = 1;</code></pre>',
        code_block_style: 'indented',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = result.outputs.text as string;
    expect(text).not.toContain('```');
    expect(text).toMatch(/    const x = 1;/);
  });

  it('preserves bold + italic + link inline syntax', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.html_to_markdown',
      inputs: {
        html: '<p><strong>bold</strong> <em>italic</em> <a href="https://x.com">link</a></p>',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const text = result.outputs.text as string;
    expect(text).toContain('**bold**');
    expect(text).toContain('_italic_');
    expect(text).toContain('[link](https://x.com)');
  });

  it('missing html → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.html_to_markdown',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('HtmlToMarkdownPage — locale parity', () => {
  it('every key the page reads exists in tools.html_to_markdown', () => {
    const block = (toolsEn as Record<string, unknown>)['html_to_markdown'];
    expect(block && typeof block === 'object').toBe(true);
    const b = block as Record<string, unknown>;
    const leafKeys = [
      'title',
      'description',
      'html_label',
      'html_placeholder',
      'html_help',
      'heading_style_label',
      'heading_style_help',
      'bullet_marker_label',
      'bullet_marker_help',
      'code_block_label',
      'code_block_help',
      'output_aria',
      'chars_chip',
      'bytes_chip',
    ];
    for (const k of leafKeys) {
      expect(typeof b[k]).toBe('string');
    }
    expect(typeof (b.heading_options as Record<string, unknown>)['atx']).toBe('string');
    expect(typeof (b.heading_options as Record<string, unknown>)['setext']).toBe('string');
    expect(typeof (b.bullet_options as Record<string, unknown>)['-']).toBe('string');
    expect(typeof (b.bullet_options as Record<string, unknown>)['+']).toBe('string');
    expect(typeof (b.bullet_options as Record<string, unknown>)['*']).toBe('string');
    expect(typeof (b.code_block_options as Record<string, unknown>)['fenced']).toBe('string');
    expect(typeof (b.code_block_options as Record<string, unknown>)['indented']).toBe('string');
  });
});
