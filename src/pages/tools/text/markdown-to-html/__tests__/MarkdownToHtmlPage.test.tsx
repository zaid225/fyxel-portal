// Smoke tests for the Markdown to HTML page (TOOL-text.markdown_to_html).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `text.markdown_to_html` resolves to a
//      lazy page via the dispatcher in
//      `pages/tools/[category]/[slug]/index.tsx`. Also locks that the
//      previously shipped tools still resolve.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: type a small markdown snippet → click Render → the
//      preview pane shows rendered HTML containing the expected elements
//      and the source pane is populated.
//   4. Sanitization on (the default): a `<script>` block in the source
//      MUST be stripped from the output HTML.
//   5. GFM table contract: a markdown table renders to a `<table>`
//      element when GFM is enabled (the default).
//   6. Runner-error contract: invoking the runner with input exceeding
//      MAX_MARKDOWN_LENGTH returns `{ ok: false, errorCode:
//      'VALIDATION_FAILED' }` — pins the boundary the page relies on.
//   7. Locale parity: every UI copy key the page references exists in
//      the en-US tools.json bundle.

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import MarkdownToHtmlPage from '@/pages/tools/text/markdown-to-html/MarkdownToHtmlPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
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
  id: 'text.markdown_to_html',
  slug: 'markdown-to-html',
  category_id: 'cat_text',
  name: 'Markdown to HTML',
  description_md: 'Render markdown to sanitized HTML.',
  input_type: 'form',
  output_type: 'html',
  plan_gate: 'free',
  metadata: null,
  sort_order: 30,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/markdown-to-html']}>
        <MarkdownToHtmlPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('MarkdownToHtmlPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['text.markdown_to_html']).toBeDefined();
    expect(getShippedToolPage('text.markdown_to_html')).toBeDefined();
    expect(getShippedToolPage('text.does_not_exist')).toBeUndefined();
  });

  it('coexists with the prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.word_counter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['text.lorem_ipsum']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(8);
  });
});

describe('MarkdownToHtmlPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /Markdown to HTML/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('renders markdown to HTML and surfaces both Preview + Source tabs', async () => {
    const user = userEvent.setup();
    renderPage();

    const textarea = await screen.findByTestId('markdown-to-html-text');
    await user.type(textarea, '# Hello world\n\nThis is **bold**.');

    await user.click(screen.getByTestId('markdown-to-html-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('markdown-to-html-preview')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    const preview = screen.getByTestId('markdown-to-html-preview');
    expect(preview.innerHTML).toMatch(/<h1[^>]*>Hello world<\/h1>/i);
    expect(preview.innerHTML).toMatch(/<strong>bold<\/strong>/i);

    // Switch to source tab and confirm the raw HTML is shown. The
    // duration + Copy controls live inside the source tab body (only
    // mounted after a tab switch in Radix), so we assert them after the
    // click.
    await user.click(screen.getByTestId('markdown-to-html-tab-source'));
    await waitFor(() => {
      expect(screen.getByTestId('markdown-to-html-source')).toBeInTheDocument();
    });
    const source = screen.getByTestId('markdown-to-html-source').textContent ?? '';
    expect(source.toLowerCase()).toContain('<h1');
    expect(source.toLowerCase()).toContain('hello world');
    expect(screen.getByTestId('markdown-to-html-duration')).toBeInTheDocument();
  });
});

describe('MarkdownToHtmlPage — sanitization contract', () => {
  it('strips <script> blocks when sanitize=true (the default)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'text.markdown_to_html',
      inputs: {
        text: 'hello\n\n<script>alert(1)</script>\n\nworld',
        sanitize: true,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const html = String(result.outputs.html ?? '');
    expect(html.toLowerCase()).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('alert(1)');
    expect(html.toLowerCase()).toContain('hello');
    expect(html.toLowerCase()).toContain('world');
  });

  it('renders GFM tables when gfm=true (the default)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    const markdown = '| Name | Value |\n| --- | --- |\n| Foo | 1 |\n| Bar | 2 |\n';
    const result = await runner!.run({
      toolId: 'text.markdown_to_html',
      inputs: { text: markdown, gfm: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const html = String(result.outputs.html ?? '');
    expect(html.toLowerCase()).toContain('<table');
    expect(html.toLowerCase()).toContain('<thead');
    expect(html.toLowerCase()).toContain('foo');
    expect(html.toLowerCase()).toContain('bar');
  });
});

describe('MarkdownToHtmlPage — error contract', () => {
  it('runner returns VALIDATION_FAILED when input exceeds MAX_MARKDOWN_LENGTH', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    expect(runner).toBeDefined();

    // 500_001 chars — one past the runner's MAX_MARKDOWN_LENGTH.
    const huge = 'a'.repeat(500_001);
    const result = await runner!.run({
      toolId: 'text.markdown_to_html',
      inputs: { text: huge },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
    expect(result.errorMessage).toMatch(/too large/i);
  });
});

describe('MarkdownToHtmlPage — locale parity', () => {
  it('exposes every UI copy key the page references', () => {
    const block = (toolsEn as Record<string, unknown>).markdown_to_html;
    expect(block).toBeTypeOf('object');
    const expectedKeys = [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'gfm_label',
      'gfm_help',
      'breaks_label',
      'breaks_help',
      'sanitize_label',
      'sanitize_help',
      'run_cta',
      'preview_heading',
      'source_heading',
      'copy_html',
      'length',
    ];
    for (const k of expectedKeys) {
      expect(block).toHaveProperty(k);
    }
  });
});
