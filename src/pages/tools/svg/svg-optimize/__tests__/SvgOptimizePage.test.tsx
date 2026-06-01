// Smoke tests for the SVG Optimizer page (TOOL-svg.svg_optimize).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `svg.svg_optimize` resolves; total shipped
//      count floor ≥ 40 (39 prior + this one).
//   2. Fallback manifest resolves `/tools/svg/svg-optimize` via the SVG
//      CATEGORY_META row that svg_to_png seeded. Sibling svg-to-png still
//      resolves (no regression).
//   3. Header renders the tool name supplied by the shell.
//   4. Happy path: paste SVG with comments + editor-data + namespaces →
//      run (defaults: strip all three) → `<pre>` output contains the
//      minified SVG, comments + sodipodi attrs + xmlns:sodipodi are gone,
//      bytes / reduction / duration chips visible, download anchor wired
//      with a `data:image/svg+xml` href.
//   5. Toggle path: enable keep_comments + keep_editor_data + keep_namespaces
//      → run → comment block survives, sodipodi attr survives, xmlns:sodipodi
//      survives.
//   6. Runner contract pins via direct dispatch — independent of the UI:
//      defaults strip comments; keep_comments=true preserves them; non-SVG
//      → VALIDATION_FAILED.
//   7. Error path: empty input → destructive Alert + placeholder retained,
//      no output leak.
//   8. Locale parity: `tools.svg_optimize` exposes every key the page reads
//      via `t(...)`.

import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import SvgOptimizePage from '@/pages/tools/svg/svg-optimize/SvgOptimizePage';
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
  id: 'svg.svg_optimize',
  slug: 'svg-optimize',
  category_id: 'cat_svg',
  name: 'SVG Optimizer',
  description_md: 'Shrink any SVG by stripping XML declarations, comments, editor metadata.',
  input_type: 'form',
  output_type: 'text',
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
      <MemoryRouter initialEntries={['/tools/svg/svg-optimize']}>
        <SvgOptimizePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

// Fixture SVG that exercises every code path in the runner:
//   - XML processing instruction → always stripped.
//   - <!-- comment --> → stripped unless keep_comments=true.
//   - sodipodi:* attr + <metadata> block + xmlns:sodipodi declaration →
//     stripped unless keep_editor_data=true (xmlns lingers when
//     keep_namespaces=true).
//   - extra whitespace inside opening tag + between tags → always collapsed.
const FAT_SVG =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<!-- Designed by Acme -->\n' +
  '<svg xmlns="http://www.w3.org/2000/svg"     xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.0.dtd" ' +
  'width="24" height="24" sodipodi:docname="icon.svg">\n' +
  '  <metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description/></rdf:RDF></metadata>\n' +
  '  <rect width="24" height="24" fill="#000"/>\n' +
  '</svg>';

describe('SvgOptimizePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['svg.svg_optimize']).toBeDefined();
    expect(getShippedToolPage('svg.svg_optimize')).toBeDefined();
    expect(getShippedToolPage('svg.does_not_exist')).toBeUndefined();
  });

  it('shipped count floor advanced to 40 with this ship', () => {
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(40);
  });

  it('fallback manifest resolves svg/svg-optimize via the SVG CATEGORY_META row', () => {
    const fallback = findShippedToolFallback('svg', 'svg-optimize');
    expect(fallback).not.toBeNull();
    expect(fallback?.tool.id).toBe('svg.svg_optimize');
    expect(fallback?.tool.name).toBe('SVG Optimizer');
    expect(fallback?.category.slug).toBe('svg');
    expect(fallback?.category.id).toBe('cat_svg');
  });

  it('fallback manifest still resolves the sibling svg-to-png (no regression)', () => {
    expect(findShippedToolFallback('svg', 'svg-to-png')).not.toBeNull();
  });

  it('fallback manifest still resolves prior-category shipped pages', () => {
    expect(findShippedToolFallback('code', 'yaml-formatter')).not.toBeNull();
    expect(findShippedToolFallback('css', 'gradient-generator')).not.toBeNull();
    expect(findShippedToolFallback('color', 'color-converter')).not.toBeNull();
  });
});

describe('SvgOptimizePage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /SVG Optimizer/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the output placeholder before the first run', () => {
    renderPage();
    expect(screen.getByTestId('svg-optimize-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('svg-optimize-output')).not.toBeInTheDocument();
    expect(screen.queryByTestId('svg-optimize-error')).not.toBeInTheDocument();
  });
});

describe('SvgOptimizePage — happy path (defaults strip everything)', () => {
  it('strips comments + editor data + namespaces; renders chips + download', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('svg-optimize-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: FAT_SVG } });

    await user.click(screen.getByTestId('svg-optimize-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('svg-optimize-output')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const output = screen.getByTestId('svg-optimize-output').textContent ?? '';
    // Editor / comments cleanup.
    expect(output).not.toContain('Designed by Acme');
    expect(output).not.toContain('sodipodi:docname');
    expect(output).not.toContain('xmlns:sodipodi');
    expect(output).not.toContain('<metadata');
    expect(output).not.toContain('<?xml');
    // Geometry survives.
    expect(output).toContain('<rect');
    expect(output).toContain('fill="#000"');

    // Chips.
    expect(screen.getByTestId('svg-optimize-original-chip')).toBeInTheDocument();
    expect(screen.getByTestId('svg-optimize-minified-chip')).toBeInTheDocument();
    expect(screen.getByTestId('svg-optimize-reduction-chip')).toBeInTheDocument();
    expect(screen.getByTestId('svg-optimize-duration')).toBeInTheDocument();

    // Download anchor wired to a data: URL containing the minified SVG.
    const download = screen.getByTestId('svg-optimize-download') as HTMLAnchorElement;
    const href = download.getAttribute('href') ?? '';
    expect(href.startsWith('data:image/svg+xml')).toBe(true);
    expect(download.getAttribute('download')).toBe('svg-optimized.svg');
  });
});

describe('SvgOptimizePage — toggle path (keep everything)', () => {
  it('keep_comments + keep_editor_data + keep_namespaces preserves editor data', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('svg-optimize-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: FAT_SVG } });

    await user.click(screen.getByTestId('svg-optimize-keep-comments'));
    await user.click(screen.getByTestId('svg-optimize-keep-editor-data'));
    await user.click(screen.getByTestId('svg-optimize-keep-namespaces'));

    await user.click(screen.getByTestId('svg-optimize-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('svg-optimize-output')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const output = screen.getByTestId('svg-optimize-output').textContent ?? '';
    expect(output).toContain('Designed by Acme');
    expect(output).toContain('sodipodi:docname');
    expect(output).toContain('xmlns:sodipodi');
    expect(output).toContain('<metadata');
  });
});

describe('SvgOptimizePage — runner contract (direct)', () => {
  it('defaults strip comments + sodipodi attrs + xmlns:sodipodi', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_optimize',
      inputs: { svg: FAT_SVG },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const code = String(result.outputs.code);
    expect(code).not.toContain('Designed by Acme');
    expect(code).not.toContain('sodipodi:docname');
    expect(code).not.toContain('xmlns:sodipodi');
    expect(code).toContain('<rect');
    expect(typeof result.outputs.byte_size).toBe('number');
    expect(typeof result.outputs.original_byte_size).toBe('number');
    expect(typeof result.outputs.reduction_pct).toBe('number');
    expect((result.outputs.byte_size as number) <
      (result.outputs.original_byte_size as number)).toBe(true);
  });

  it('keep_comments=true preserves comment blocks', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_optimize',
      inputs: { svg: FAT_SVG, keep_comments: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('Designed by Acme');
  });

  it('keep_editor_data=true preserves sodipodi attrs', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_optimize',
      inputs: { svg: FAT_SVG, keep_editor_data: true },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(String(result.outputs.code)).toContain('sodipodi:docname');
  });

  it('input without an <svg> root returns VALIDATION_FAILED', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_optimize',
      inputs: { svg: '<not-svg/>' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('empty input returns VALIDATION_FAILED', async () => {
    const { svgClientRunner } = await import('@/lib/runners/svg-client-runner');
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_optimize',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('SvgOptimizePage — error path', () => {
  it('shows a destructive alert when input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('svg-optimize-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('svg-optimize-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    expect(screen.queryByTestId('svg-optimize-output')).not.toBeInTheDocument();
    expect(screen.getByTestId('svg-optimize-output-placeholder')).toBeInTheDocument();
  });
});

describe('SvgOptimizePage — locale parity', () => {
  it('every key the page reads exists in tools.svg_optimize', () => {
    const block = (toolsEn as Record<string, unknown>)['svg_optimize'];
    expect(block && typeof block === 'object').toBe(true);
    const b = block as Record<string, unknown>;
    const leafKeys = [
      'title',
      'description',
      'svg_label',
      'svg_placeholder',
      'svg_help',
      'keep_comments_label',
      'keep_comments_help',
      'keep_editor_data_label',
      'keep_editor_data_help',
      'keep_namespaces_label',
      'keep_namespaces_help',
      'run_cta',
      'code_aria',
      'copy_cta',
      'download_cta',
      'original_chip',
      'minified_chip',
      'reduction_chip',
      'savings_summary',
    ];
    for (const k of leafKeys) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
