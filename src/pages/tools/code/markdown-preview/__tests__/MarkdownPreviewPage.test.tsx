// Smoke tests for MarkdownPreviewPage (TOOL-code.markdown_preview).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import MarkdownPreviewPage from '@/pages/tools/code/markdown-preview/MarkdownPreviewPage';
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
  id: 'code.markdown_preview',
  slug: 'markdown-preview',
  category_id: 'cat_code',
  name: 'Markdown Preview',
  description_md: 'Markdown preview.',
  input_type: 'textarea',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 80,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/markdown-preview']}>
        <MarkdownPreviewPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('MarkdownPreviewPage — registry', () => {
  it('is registered + fallback resolves + prior code fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.markdown_preview']).toBeDefined();
    expect(getShippedToolPage('code.markdown_preview')).toBeDefined();
    expect(findShippedToolFallback('code', 'markdown-preview')).not.toBeNull();
    expect(findShippedToolFallback('code', 'json-to-zod')).not.toBeNull();
    expect(findShippedToolFallback('code', 'http-status-reference')).not.toBeNull();
  });
});

describe('MarkdownPreviewPage — render + happy path', () => {
  it('renders an H1 from # syntax', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('md-preview-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('md-preview-md')) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: '# Hello\n\n**bold** text' } });
    await user.click(screen.getByTestId('md-preview-run'));

    await waitFor(
      () => expect(screen.getByTestId('md-preview-rendered')).toBeInTheDocument(),
      { timeout: 4000 },
    );
    const rendered = screen.getByTestId('md-preview-rendered');
    expect(rendered.innerHTML).toContain('<h1');
    expect(rendered.innerHTML).toContain('Hello');
    expect(rendered.innerHTML).toContain('<strong>bold</strong>');
  });
});

describe('MarkdownPreviewPage — runner contracts (direct)', () => {
  it('renders inline syntax (bold, italic, link)', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.markdown_preview',
      inputs: { markdown: '**bold** *italic* [link](https://x.com)' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    const html = result.outputs.html as string;
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('href="https://x.com"');
  });

  it('strips <script> tags via DOMPurify sanitization', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.markdown_preview',
      inputs: { markdown: 'Hello <script>alert(1)</script> world' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.html as string).not.toContain('<script');
    expect(result.outputs.html as string).not.toContain('alert(1)');
  });

  it('missing markdown → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.markdown_preview',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('MarkdownPreviewPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).markdown_preview as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'markdown_label',
      'markdown_placeholder',
      'markdown_help',
      'allow_images_label',
      'allow_images_help',
      'allow_links_label',
      'allow_links_help',
      'run_cta',
      'rendered_heading',
      'rendered_aria',
      'view_html_label',
      'copy_html_cta',
      'chars_chip',
      'bytes_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
