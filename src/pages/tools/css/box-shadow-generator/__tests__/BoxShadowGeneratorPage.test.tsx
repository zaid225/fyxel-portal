// Smoke tests for the CSS Box Shadow Generator page (TOOL-css.box_shadow_generator).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `css.box_shadow_generator` resolves to a
//      mapped lazy page; registry contains the prior shipped pages plus
//      this one (sanity floor >= 37 — gradient_generator + box_shadow).
//   2. Fallback manifest routes `/tools/css/box-shadow-generator` even
//      with no live catalog; the `css` CATEGORY_META row added by
//      gradient_generator is reused as-is, so this ship pins the
//      idempotency of that row across multiple css-* tools.
//   3. Header renders with the tool name from the shell.
//   4. Happy path: seed layer (`{x:0,y:4,blur:8,spread:0,color:rgba(0,0,0,0.25)}`)
//      → Run → preview tile + `box-shadow: 0px 4px 8px 0px rgba(0, 0, 0, 0.25);`
//      CSS + duration + layer_count chips all surface.
//   5. Runner-direct multi-layer contract: stack two layers (outset +
//      inset) and verify the runner joins them with `,` and prefixes the
//      inset layer with `inset `.
//   6. Runner-direct inset boolean → emits the `inset ` prefix verbatim.
//   7. Runner-direct color normalisation: `color: '#000'` (3-digit hex)
//      is accepted (`validColor`) and surfaces in the value string
//      unchanged.
//   8. Runner-direct empty `shadows: []` → `VALIDATION_FAILED` (NOT
//      `HANDLER_THREW` — the runner's array-empty branch raises
//      `ValidationError`).
//   9. Runner-direct invalid color (`color: 'not-a-color-xyz'`) →
//      `VALIDATION_FAILED`.
//  10. Runner-direct non-object shadow entry (`shadows: [42]`) →
//      `VALIDATION_FAILED`.
//  11. Layer add / remove bounds: at MIN (1) Remove is disabled; can add
//      up to MAX (8), further adds blocked; Remove on a 2-row list drops
//      the row and re-enables Remove only when count > MIN.
//  12. Pre-first-run placeholder visible; preview / CSS / duration /
//      layer-count chip all hidden.
//  13. Error path: setting a layer's color to a bogus string surfaces
//      the error alert AND keeps the placeholder (no preview leak).
//  14. Locale parity: `tools.box_shadow_generator` exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import BoxShadowGeneratorPage from '@/pages/tools/css/box-shadow-generator/BoxShadowGeneratorPage';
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
  id: 'cat_css',
  slug: 'css',
  name: 'CSS & Design',
  icon: 'Paintbrush',
  description: 'CSS gradients, shadows, layout helpers, and design generators.',
  sort_order: 55,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'css.box_shadow_generator',
  slug: 'box-shadow-generator',
  category_id: 'cat_css',
  name: 'CSS Box Shadow Generator',
  description_md: 'Stack box-shadow layers and copy CSS.',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 25,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/css/box-shadow-generator']}>
        <BoxShadowGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('BoxShadowGeneratorPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['css.box_shadow_generator']).toBeDefined();
    expect(getShippedToolPage('css.box_shadow_generator')).toBeDefined();
    expect(getShippedToolPage('css.does_not_exist')).toBeUndefined();
  });

  it('keeps the gradient_generator family entry alongside this one', () => {
    // After this ship the registry contains the prior 36 pages + this
    // one → 37 minimum. Assert >= 37 to stay forward-compatible.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(37);
    expect(SHIPPED_TOOL_PAGES['css.gradient_generator']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['css.box_shadow_generator']).toBeDefined();
  });
});

describe('BoxShadowGeneratorPage — fallback manifest', () => {
  it('routes `/tools/css/box-shadow-generator` through the fallback when the live catalog has no css category', () => {
    const fallback = findShippedToolFallback('css', 'box-shadow-generator');
    expect(fallback).not.toBeNull();
    if (!fallback) return;
    expect(fallback.tool.id).toBe('css.box_shadow_generator');
    expect(fallback.category.slug).toBe('css');
    expect(fallback.category.name).toBe('CSS & Design');
  });

  it('the gradient_generator fallback still resolves — css CATEGORY_META row is reusable across multiple tools', () => {
    const gradient = findShippedToolFallback('css', 'gradient-generator');
    expect(gradient).not.toBeNull();
    if (!gradient) return;
    expect(gradient.tool.id).toBe('css.gradient_generator');
  });

  it('returns null for an unshipped css tool slug', () => {
    // 2026-05-30: was 'border-radius-playground' then 'clippath-generator'.
    // Both shipped. Moved sentinel to 'preprocessor-converter' which
    // remains unshipped (NOT_IMPLEMENTED for non-trivial language pairs).
    expect(findShippedToolFallback('css', 'preprocessor-converter')).toBeNull();
  });
});

describe('BoxShadowGeneratorPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /CSS Box Shadow Generator/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('Run dispatches to the runner and surfaces the preview + CSS code + chips', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('box-shadow-generator-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('box-shadow-generator-css')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const cssText = screen.getByTestId('box-shadow-generator-css').textContent ?? '';
    expect(cssText).toMatch(/^box-shadow: /);
    expect(cssText).toContain('rgba(0, 0, 0, 0.25)');
    // Default seeded layer: x=0, y=4, blur=8, spread=0 → all four px tokens
    // appear in the formatted output even after round-trip.
    expect(cssText).toContain('0px');
    expect(cssText).toContain('4px');
    expect(cssText).toContain('8px');

    expect(screen.getByTestId('box-shadow-generator-preview')).toBeInTheDocument();
    expect(screen.getByTestId('box-shadow-generator-duration')).toBeInTheDocument();
    expect(screen.getByTestId('box-shadow-generator-layer-count')).toBeInTheDocument();
  });
});

describe('BoxShadowGeneratorPage — runner contracts', () => {
  it('single-layer outset shadow round-trips through the runner with normalised px tokens', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: {
        shadows: [
          { x: 0, y: 4, blur: 8, spread: 0, color: 'rgba(0, 0, 0, 0.25)', inset: false },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('0px 4px 8px 0px rgba(0, 0, 0, 0.25)');
    expect(result.outputs.css).toBe('box-shadow: 0px 4px 8px 0px rgba(0, 0, 0, 0.25);');
    expect(result.outputs.layer_count).toBe(1);
  });

  it('stacks multi-layer shadows comma-joined with inset prefix on inset layers', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: {
        shadows: [
          { x: 0, y: 2, blur: 6, spread: 0, color: '#000000', inset: false },
          { x: 0, y: -2, blur: 4, spread: 1, color: '#ffffff', inset: true },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe(
      '0px 2px 6px 0px #000000, inset 0px -2px 4px 1px #ffffff',
    );
    expect(result.outputs.layer_count).toBe(2);
  });

  it('inset boolean flips the leading keyword for that layer only', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: { shadows: [{ x: 1, y: 1, blur: 2, spread: 0, color: '#000000', inset: true }] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe('inset 1px 1px 2px 0px #000000');
  });

  it('accepts 3-digit hex (validColor allowlist) and surfaces it verbatim', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: { shadows: [{ x: 0, y: 2, blur: 4, spread: 0, color: '#000', inset: false }] },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toContain('#000');
    // Pin the spec: the runner does NOT canonicalize 3-digit hex to
    // 6-digit hex; the user-supplied form survives untouched.
    expect(result.outputs.value).toBe('0px 2px 4px 0px #000');
  });

  it('runner emits VALIDATION_FAILED on empty shadows array', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: { shadows: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner rejects an unparseable shadow color with VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: {
        shadows: [{ x: 0, y: 0, blur: 4, spread: 0, color: 'not-a-color-xyz' }],
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner rejects a non-object shadow entry with VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.box_shadow_generator',
      inputs: { shadows: [42] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('BoxShadowGeneratorPage — layer list bounds', () => {
  it('disables the Remove button when only one layer remains (MIN_LAYERS=1)', () => {
    renderPage();
    expect(screen.getByTestId('box-shadow-generator-layer-remove-0')).toBeDisabled();
  });

  it('disables Add Layer when the list reaches the maximum (MAX_LAYERS=8)', async () => {
    const user = userEvent.setup();
    renderPage();

    const addBtn = screen.getByTestId('box-shadow-generator-add-layer');
    // Start at 1 → click Add 7 times to reach 8.
    for (let i = 0; i < 7; i += 1) {
      await user.click(addBtn);
    }
    expect(screen.getByTestId('box-shadow-generator-add-layer')).toBeDisabled();
    expect(screen.getByTestId('box-shadow-generator-layer-row-7')).toBeInTheDocument();
  });

  it('Remove drops the row, and the resulting single layer can no longer be removed', async () => {
    const user = userEvent.setup();
    renderPage();

    const addBtn = screen.getByTestId('box-shadow-generator-add-layer');
    await user.click(addBtn); // 2 rows
    expect(screen.getByTestId('box-shadow-generator-layer-row-1')).toBeInTheDocument();

    // With 2 rows the Remove button on row 0 should now be enabled.
    const removeBtn = screen.getByTestId('box-shadow-generator-layer-remove-0');
    expect(removeBtn).not.toBeDisabled();
    await user.click(removeBtn);

    expect(screen.queryByTestId('box-shadow-generator-layer-row-1')).not.toBeInTheDocument();
    // Back at 1 row → Remove disabled again.
    expect(screen.getByTestId('box-shadow-generator-layer-remove-0')).toBeDisabled();
  });
});

describe('BoxShadowGeneratorPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the preview / CSS code / chips) before Generate is clicked', () => {
    renderPage();
    expect(
      screen.getByTestId('box-shadow-generator-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('box-shadow-generator-preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('box-shadow-generator-css')).not.toBeInTheDocument();
    expect(screen.queryByTestId('box-shadow-generator-duration')).not.toBeInTheDocument();
    expect(screen.queryByTestId('box-shadow-generator-layer-count')).not.toBeInTheDocument();
  });
});

describe('BoxShadowGeneratorPage — error contract', () => {
  it('shows an error alert when the user sets a layer color to a bogus string', async () => {
    const user = userEvent.setup();
    renderPage();

    // Pin the runner's color allowlist via the page: `not-a-color-xyz`
    // is not hex / rgb / hsl / named → VALIDATION_FAILED.
    const colorInput = screen.getByTestId(
      'box-shadow-generator-color-0',
    ) as HTMLInputElement;
    fireEvent.change(colorInput, { target: { value: 'not-a-color-xyz' } });

    await user.click(screen.getByTestId('box-shadow-generator-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('box-shadow-generator-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // Preview surface stays in placeholder mode — no preview leak.
    expect(
      screen.getByTestId('box-shadow-generator-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('box-shadow-generator-preview')).not.toBeInTheDocument();
  });
});

describe('BoxShadowGeneratorPage — locale parity', () => {
  it('exposes every key the page reads from tools.box_shadow_generator', () => {
    const block = (toolsEn as Record<string, unknown>)
      .box_shadow_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'layers_label',
      'layers_counter',
      'layer_heading',
      'layer_remove_aria',
      'x_label',
      'y_label',
      'blur_label',
      'spread_label',
      'color_aria',
      'color_placeholder',
      'inset_label',
      'add_layer_cta',
      'run_cta',
      'preview_aria',
      'css_label',
      'layer_count_chip',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
