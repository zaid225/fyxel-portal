// Smoke tests for CodeToImagePage (TOOL-code.code_to_image).
//
// html2canvas requires a real browser canvas API that jsdom doesn't fully
// implement. We mock the module with vi.mock so the runner's dispatch +
// output-shape paths are still exercised end-to-end without depending on
// a real rasterizer. The mock returns a stable canvas whose toDataURL
// emits a 1×1 PNG fixture — enough to verify the page reads png_data_url /
// width / height / byte_size and renders the `<img>` preview.

import { describe, it, expect, vi, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import CodeToImagePage from '@/pages/tools/code/code-to-image/CodeToImagePage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// 1×1 transparent PNG (smallest possible valid PNG payload).
const MOCK_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

// 2026-05-30: runner swapped from html2canvas → html2canvas-pro to support
// modern CSS color functions (oklch / lab / color) used by Tailwind v4
// theme tokens. The mock target moves with the import.
vi.mock('html2canvas-pro', () => {
  return {
    default: vi.fn(async () => {
      // Build a minimal canvas-like object that the runner expects.
      const fakeCanvas: Pick<HTMLCanvasElement, 'width' | 'height'> & {
        toDataURL: () => string;
      } = {
        width: 200,
        height: 80,
        toDataURL: () => MOCK_PNG,
      };
      return fakeCanvas as unknown as HTMLCanvasElement;
    }),
  };
});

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
  id: 'code.code_to_image',
  slug: 'code-to-image',
  category_id: 'cat_code',
  name: 'Code to Image',
  description_md: 'Render code to PNG.',
  input_type: 'textarea',
  output_type: 'image',
  plan_gate: 'free',
  metadata: null,
  sort_order: 90,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/code-to-image']}>
        <CodeToImagePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('CodeToImagePage — registry', () => {
  it('is registered + fallback resolves + prior code fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.code_to_image']).toBeDefined();
    expect(getShippedToolPage('code.code_to_image')).toBeDefined();
    expect(findShippedToolFallback('code', 'code-to-image')).not.toBeNull();
    expect(findShippedToolFallback('code', 'js-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'markdown-preview')).not.toBeNull();
  });
});

describe('CodeToImagePage — render + happy path', () => {
  it('renders the PNG preview with dimensions + bytes + theme/language badges', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('code-to-image-output-placeholder')).toBeInTheDocument();

    const ta = (await screen.findByTestId('code-to-image-code')) as HTMLTextAreaElement;
    fireEvent.change(ta, { target: { value: 'const greeting = "hi";' } });
    await user.click(screen.getByTestId('code-to-image-run'));

    const preview = (await screen.findByTestId('code-to-image-preview')) as HTMLImageElement;
    expect(preview.src).toBe(MOCK_PNG);
    expect(screen.getByTestId('code-to-image-dimensions').textContent).toContain('200');
    expect(screen.getByTestId('code-to-image-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('code-to-image-duration')).toBeInTheDocument();
    expect(screen.getByTestId('code-to-image-lang-badge').textContent).toBe('javascript');
    // 2026-05-30: theme was 'dark'|'light'; expanded to 5 syntax-highlight themes
    // (github-dark default). The Badge renders the runner-returned theme name.
    expect(screen.getByTestId('code-to-image-theme-badge').textContent).toBe('github-dark');

    const download = screen.getByTestId('code-to-image-download') as HTMLAnchorElement;
    expect(download.getAttribute('href')).toBe(MOCK_PNG);
    expect(download.getAttribute('download')).toBe('code.png');
  });

  // Note: there's no user-reachable VALIDATION_FAILED path from this page
  // because code-runner's requireString accepts empty strings (same
  // divergence as text-runner pinned in TextSplitterPage). The runner-
  // direct missing-code test below pins the contract via `inputs: {}`
  // which the page never sends — so the page-side error Alert only fires
  // for HANDLER_THREW (e.g. if html2canvas itself rejects). The current
  // mock always resolves, so no UI error-path spec is meaningful here.
});

describe('CodeToImagePage — runner contracts (direct)', () => {
  it('default options return all 7 output fields + theme=dark + font_size=14', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.code_to_image',
      inputs: { code: 'const x = 1;' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(typeof result.outputs.png_data_url).toBe('string');
    expect(result.outputs.width).toBe(200);
    expect(result.outputs.height).toBe(80);
    expect((result.outputs.byte_size as number) > 0).toBe(true);
    expect(result.outputs.theme).toBe('github-dark');
    expect(result.outputs.language).toBe('javascript');
    expect(result.outputs.font_size).toBe(14);
  });

  it('theme override (light) + custom language + clamped font_size', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.code_to_image',
      inputs: {
        code: 'print("hi")',
        theme: 'github-light',
        language: 'python',
        font_size: 999, // clamps to 28
        padding: 1, // clamps to 8
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.theme).toBe('github-light');
    expect(result.outputs.language).toBe('python');
    expect(result.outputs.font_size).toBe(28);
  });

  it('missing code → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.code_to_image',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('CodeToImagePage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).code_to_image as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'code_label',
      'code_placeholder',
      'code_help',
      'theme_label',
      'language_label',
      'font_size_label',
      'padding_label',
      'run_cta',
      'preview_aria',
      'download_cta',
      'dimensions_chip',
      'bytes_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
    const themeOpts = b.theme_options as Record<string, unknown>;
    for (const k of ['github-dark', 'github-light', 'monokai', 'dracula', 'nord']) {
      expect(typeof themeOpts[k]).toBe('string');
    }
  });
});
