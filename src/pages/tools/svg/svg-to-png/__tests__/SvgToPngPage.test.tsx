// Smoke tests for the SVG → PNG page (TOOL-svg.svg_to_png).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `svg.svg_to_png` resolves; total shipped
//      count floor ≥ 39 (38 prior + this one).
//   2. Fallback manifest resolves `/tools/svg/svg-to-png` → the new SVG
//      category fixture (first tool in the family, pins the new
//      CATEGORY_META row).
//   3. Header renders the tool name supplied by the shell.
//   4. Happy path: paste SVG → run → `<img>` preview + dimensions chip +
//      byte-size chip + duration chip + download anchor visible. Image +
//      canvas + URL.createObjectURL are mocked because jsdom doesn't
//      rasterize.
//   5. Error path: invalid input (no `<svg>` root) → destructive Alert +
//      placeholder retained, no preview leak.
//   6. Locale parity: `tools.svg_to_png` exposes every key the page reads
//      via `t(...)`. Pins title, description, labels, helpers, scale
//      options (1/2/3/4), CTAs, and chip strings.

import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import SvgToPngPage from '@/pages/tools/svg/svg-to-png/SvgToPngPage';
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
  id: 'cat_svg',
  slug: 'svg',
  name: 'SVG Tools',
  icon: 'Image',
  description: 'SVG optimization, rasterization, conversion, and generative pattern tools.',
  sort_order: 60,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'svg.svg_to_png',
  slug: 'svg-to-png',
  category_id: 'cat_svg',
  name: 'SVG to PNG',
  description_md: 'Rasterize any SVG into a downloadable PNG using your browser.',
  input_type: 'form',
  output_type: 'image',
  plan_gate: 'free',
  metadata: null,
  sort_order: 60,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/svg/svg-to-png']}>
        <SvgToPngPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Browser-raster mocks. jsdom has `Image` and `<canvas>` but neither
// actually decodes SVG → bitmap, so the test stubs them with stable values
// that exercise the runner's dispatch + page's output-rendering paths.
// ─────────────────────────────────────────────────────────────────────────
const MOCK_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

let originalImage: typeof Image;
let originalGetContext: typeof HTMLCanvasElement.prototype.getContext;
let originalToDataUrl: typeof HTMLCanvasElement.prototype.toDataURL;
let originalCreateObjectURL: typeof URL.createObjectURL;
let originalRevokeObjectURL: typeof URL.revokeObjectURL;

beforeAll(() => {
  originalImage = (globalThis as { Image: typeof Image }).Image;
  originalGetContext = HTMLCanvasElement.prototype.getContext;
  originalToDataUrl = HTMLCanvasElement.prototype.toDataURL;
  originalCreateObjectURL = URL.createObjectURL;
  originalRevokeObjectURL = URL.revokeObjectURL;
});

beforeEach(() => {
  class MockImage {
    onload: (() => void) | null = null;
    onerror: ((err?: unknown) => void) | null = null;
    width = 24;
    height = 24;
    set src(_v: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  (globalThis as { Image: unknown }).Image = MockImage as unknown as typeof Image;

  HTMLCanvasElement.prototype.getContext = function getContext(
    this: HTMLCanvasElement,
    contextId: string,
  ): unknown {
    if (contextId !== '2d') return null;
    return {
      fillStyle: '',
      fillRect: () => undefined,
      drawImage: () => undefined,
    };
  } as typeof HTMLCanvasElement.prototype.getContext;

  HTMLCanvasElement.prototype.toDataURL = function toDataURL(): string {
    return MOCK_PNG;
  } as typeof HTMLCanvasElement.prototype.toDataURL;

  URL.createObjectURL = () => 'blob:mock';
  URL.revokeObjectURL = () => undefined;
});

afterEach(() => {
  (globalThis as { Image: typeof Image }).Image = originalImage;
  HTMLCanvasElement.prototype.getContext = originalGetContext;
  HTMLCanvasElement.prototype.toDataURL = originalToDataUrl;
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe('SvgToPngPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['svg.svg_to_png']).toBeDefined();
    expect(getShippedToolPage('svg.svg_to_png')).toBeDefined();
    expect(getShippedToolPage('svg.does_not_exist')).toBeUndefined();
  });

  it('shipped count floor advanced to 39 with this ship', () => {
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(39);
  });

  it('fallback manifest resolves svg/svg-to-png via the new SVG category row', () => {
    const fallback = findShippedToolFallback('svg', 'svg-to-png');
    expect(fallback).not.toBeNull();
    expect(fallback?.tool.id).toBe('svg.svg_to_png');
    expect(fallback?.tool.name).toBe('SVG to PNG');
    expect(fallback?.category.slug).toBe('svg');
    expect(fallback?.category.id).toBe('cat_svg');
  });

  it('fallback manifest still resolves prior shipped pages (prior categories untouched)', () => {
    expect(findShippedToolFallback('code', 'yaml-formatter')).not.toBeNull();
    expect(findShippedToolFallback('css', 'gradient-generator')).not.toBeNull();
    expect(findShippedToolFallback('color', 'color-converter')).not.toBeNull();
  });
});

describe('SvgToPngPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /SVG to PNG/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the input placeholder before the first run', () => {
    renderPage();
    expect(screen.getByTestId('svg-to-png-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('svg-to-png-preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('svg-to-png-error')).not.toBeInTheDocument();
  });
});

describe('SvgToPngPage — happy path', () => {
  it('renders the PNG preview, dimensions, byte-size, duration, and download link', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('svg-to-png-input')) as HTMLTextAreaElement;
    fireEvent.change(input, {
      target: {
        value:
          '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24"/></svg>',
      },
    });

    await user.click(screen.getByTestId('svg-to-png-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('svg-to-png-preview')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const preview = screen.getByTestId('svg-to-png-preview') as HTMLImageElement;
    expect(preview.src).toBe(MOCK_PNG);

    // Default scale=1 → 24×24 render. Chip uses the i18n `dimensions_chip`
    // template `{{width}}×{{height}} px`.
    expect(screen.getByTestId('svg-to-png-dimensions').textContent).toContain('24');
    expect(screen.getByTestId('svg-to-png-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('svg-to-png-duration')).toBeInTheDocument();

    const download = screen.getByTestId('svg-to-png-download') as HTMLAnchorElement;
    expect(download.getAttribute('href')).toBe(MOCK_PNG);
    expect(download.getAttribute('download')).toBe('svg-to-png.png');
  });
});

describe('SvgToPngPage — runner contract (direct)', () => {
  it('runner returns scaled dimensions when scale=2 is supplied', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_to_png',
      inputs: {
        svg: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>',
        scale: 2,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.width).toBe(48);
    expect(result.outputs.height).toBe(48);
    expect(result.outputs.svg_width).toBe(24);
    expect(result.outputs.svg_height).toBe(24);
    expect(result.outputs.scale).toBe(2);
  });

  it('runner returns VALIDATION_FAILED when svg is missing', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_to_png',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner returns VALIDATION_FAILED when input lacks an <svg> root', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_to_png',
      inputs: { svg: '<not-svg/>' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner clamps absurd scale values into the supported range', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_to_png',
      inputs: {
        svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
        scale: 999,
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // Clamp max = 6 → width = 10 * 6 = 60.
    expect(result.outputs.scale).toBe(6);
    expect(result.outputs.width).toBe(60);
    expect(result.outputs.height).toBe(60);
  });
});

describe('SvgToPngPage — error path', () => {
  it('shows a destructive alert when the SVG input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave the textarea empty — runner raises VALIDATION_FAILED.
    await user.click(screen.getByTestId('svg-to-png-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('svg-to-png-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Output panel stays in placeholder state — no preview leak.
    expect(screen.queryByTestId('svg-to-png-preview')).not.toBeInTheDocument();
    expect(screen.getByTestId('svg-to-png-output-placeholder')).toBeInTheDocument();
  });
});

describe('SvgToPngPage — locale parity', () => {
  it('every key the page reads exists in tools.svg_to_png', () => {
    const block = (toolsEn as Record<string, unknown>)['svg_to_png'];
    expect(block && typeof block === 'object').toBe(true);
    const b = block as Record<string, unknown>;
    const leafKeys = [
      'title',
      'description',
      'svg_label',
      'svg_placeholder',
      'svg_help',
      'scale_label',
      'scale_help',
      'background_label',
      'background_help',
      'background_placeholder',
      'run_cta',
      'preview_aria',
      'download_cta',
      'dimensions_chip',
      'bytes',
    ];
    for (const k of leafKeys) {
      expect(typeof b[k]).toBe('string');
    }
    const scaleOpts = b['scale_options'];
    expect(scaleOpts && typeof scaleOpts === 'object').toBe(true);
    const s = scaleOpts as Record<string, unknown>;
    for (const opt of ['1', '2', '3', '4']) {
      expect(typeof s[opt]).toBe('string');
    }
  });
});
