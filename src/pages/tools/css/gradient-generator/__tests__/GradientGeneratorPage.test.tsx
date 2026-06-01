// Smoke tests for the CSS Gradient Generator page (TOOL-css.gradient_generator).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `css.gradient_generator` resolves to a
//      mapped lazy page; the registry contains the prior 35 shipped
//      pages plus this one (sanity floor ≥ 36).
//   2. Fallback manifest opens the `css` family for routing — direct
//      navigation to `/tools/css/gradient-generator` without a live
//      catalog still resolves through `findShippedToolFallback`.
//   3. Header renders with the tool name from the shell.
//   4. Happy path (linear): seeds `#6366f1 / #ec4899` → Run → preview
//      element + `background-image: linear-gradient(...)` code + duration
//      chip all surface.
//   5. Runner-direct linear contract: `{type:'linear', colors:['#000','#fff'], angle:45}`
//      yields `value === 'linear-gradient(45deg, #000, #fff)'`.
//   6. Runner-direct radial contract: type=radial accepts shape +
//      position and produces `radial-gradient(circle at top left, ...)`.
//   7. Runner-direct conic contract: type=conic accepts angle + position
//      and produces `conic-gradient(from Xdeg at Y, ...)`.
//   8. Runner-direct empty-colors → `VALIDATION_FAILED` (NOT
//      `HANDLER_THREW` — `normalizeStops` raises `ValidationError`).
//   9. Runner-direct unknown gradient type → `VALIDATION_FAILED`.
//  10. Runner-direct unparseable color → `VALIDATION_FAILED`.
//  11. Stop add / remove: add up to MAX (8) blocks further adds; remove
//      cannot go below MIN (2).
//  12. Pre-first-run placeholder visible; result block hidden.
//  13. Locale parity: `tools.gradient_generator` exposes every key the
//      page reads via `t(...)` (including the nested `types.*` /
//      `shapes.*` keys).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import GradientGeneratorPage from '@/pages/tools/css/gradient-generator/GradientGeneratorPage';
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
  id: 'css.gradient_generator',
  slug: 'gradient-generator',
  category_id: 'cat_css',
  name: 'CSS Gradient Generator',
  description_md: 'Build linear/radial gradient and copy CSS.',
  input_type: 'form',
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
      <MemoryRouter initialEntries={['/tools/css/gradient-generator']}>
        <GradientGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('GradientGeneratorPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['css.gradient_generator']).toBeDefined();
    expect(getShippedToolPage('css.gradient_generator')).toBeDefined();
    expect(getShippedToolPage('css.does_not_exist')).toBeUndefined();
  });

  it('opens the css-* family alongside the existing shipped families', () => {
    // After this ship the registry contains the prior 35 pages + this one
    // → 36 minimum. Assert >= 36 to stay forward-compatible.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(36);
    expect(SHIPPED_TOOL_PAGES['color.contrast_checker']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['css.gradient_generator']).toBeDefined();
  });
});

describe('GradientGeneratorPage — fallback manifest', () => {
  it('routes `/tools/css/gradient-generator` through the fallback when the live catalog has no css category', () => {
    const fallback = findShippedToolFallback('css', 'gradient-generator');
    expect(fallback).not.toBeNull();
    if (!fallback) return;
    expect(fallback.tool.id).toBe('css.gradient_generator');
    expect(fallback.category.slug).toBe('css');
    expect(fallback.category.name).toBe('CSS & Design');
  });

  it('returns null for an unshipped css tool slug', () => {
    // 2026-05-30: was 'border-radius-playground' then 'clippath-generator'.
    // Both shipped. Moved sentinel to 'preprocessor-converter' which
    // remains unshipped (NOT_IMPLEMENTED for non-trivial language pairs).
    expect(findShippedToolFallback('css', 'preprocessor-converter')).toBeNull();
  });
});

describe('GradientGeneratorPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /CSS Gradient Generator/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('Run dispatches to the runner and surfaces the preview + CSS code + duration', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('gradient-generator-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('gradient-generator-css')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    const cssText = screen.getByTestId('gradient-generator-css').textContent ?? '';
    expect(cssText).toMatch(/^background-image: linear-gradient\(/);
    expect(cssText).toContain('#6366f1');
    expect(cssText).toContain('#ec4899');

    expect(screen.getByTestId('gradient-generator-preview')).toBeInTheDocument();
    expect(screen.getByTestId('gradient-generator-duration')).toBeInTheDocument();
  });

  // NOTE: the type ⇄ shape Radix Select is NOT clicked in tests — Radix's
  // `hasPointerCapture` + `scrollIntoView` calls aren't wired in jsdom (same
  // workaround as text.case_converter). The radial/conic UI contract is
  // covered indirectly by the radial/conic runner-direct tests below; the
  // happy-path UI test sticks to the default `linear` type.
});

describe('GradientGeneratorPage — runner contracts', () => {
  it('linear gradient with explicit angle round-trips through the runner', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'linear', colors: ['#000000', '#ffffff'], angle: 45 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.type).toBe('linear');
    expect(result.outputs.value).toBe('linear-gradient(45deg, #000000, #ffffff)');
    expect(result.outputs.css).toBe('background-image: linear-gradient(45deg, #000000, #ffffff);');
    expect(result.outputs.stop_count).toBe(2);
  });

  it('radial gradient accepts shape + position', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.gradient_generator',
      inputs: {
        type: 'radial',
        colors: ['#3b82f6', '#ec4899'],
        shape: 'circle',
        position: 'top left',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe(
      'radial-gradient(circle at top left, #3b82f6, #ec4899)',
    );
  });

  it('conic gradient accepts angle + position', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.gradient_generator',
      inputs: {
        type: 'conic',
        colors: ['#ff0000', '#00ff00', '#0000ff'],
        angle: 30,
        position: 'center',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.value).toBe(
      'conic-gradient(from 30deg at center, #ff0000, #00ff00, #0000ff)',
    );
    expect(result.outputs.stop_count).toBe(3);
  });

  it('runner emits VALIDATION_FAILED on missing/empty colors input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'linear', colors: [] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner rejects an unknown gradient type with VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'helical', colors: ['#000', '#fff'] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner rejects an unparseable color stop with VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('css-runner');

    const result = await runner!.run({
      toolId: 'css.gradient_generator',
      inputs: { type: 'linear', colors: ['#000', 'not-a-color-xyz'] },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('GradientGeneratorPage — stop list bounds', () => {
  it('disables Remove buttons when stops drop to the minimum (2)', async () => {
    renderPage();
    // Two seed stops → both Remove buttons should be disabled (can't go
    // below MIN_STOPS).
    expect(screen.getByTestId('gradient-generator-stop-remove-0')).toBeDisabled();
    expect(screen.getByTestId('gradient-generator-stop-remove-1')).toBeDisabled();
  });

  it('disables Add Stop when the list reaches the maximum (8)', async () => {
    const user = userEvent.setup();
    renderPage();

    const addBtn = screen.getByTestId('gradient-generator-add-stop');
    // Start at 2 → click Add 6 times to reach 8.
    for (let i = 0; i < 6; i += 1) {
      await user.click(addBtn);
    }
    expect(screen.getByTestId('gradient-generator-add-stop')).toBeDisabled();
    expect(screen.getByTestId('gradient-generator-stop-row-7')).toBeInTheDocument();
  });

  it('Remove drops the row and shrinks the list', async () => {
    const user = userEvent.setup();
    renderPage();

    const addBtn = screen.getByTestId('gradient-generator-add-stop');
    await user.click(addBtn); // 3 rows
    expect(screen.getByTestId('gradient-generator-stop-row-2')).toBeInTheDocument();

    // Now Remove on row 0 should be enabled (3 > MIN).
    const removeBtn = screen.getByTestId('gradient-generator-stop-remove-0');
    expect(removeBtn).not.toBeDisabled();
    await user.click(removeBtn);

    expect(screen.queryByTestId('gradient-generator-stop-row-2')).not.toBeInTheDocument();
  });
});

describe('GradientGeneratorPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the preview / CSS code) before Generate is clicked', () => {
    renderPage();
    expect(
      screen.getByTestId('gradient-generator-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('gradient-generator-preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gradient-generator-css')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gradient-generator-duration')).not.toBeInTheDocument();
  });
});

describe('GradientGeneratorPage — error contract', () => {
  it('shows an error alert when the user blanks every color stop', async () => {
    const user = userEvent.setup();
    renderPage();

    // Blank both color inputs — runner's `validColor` will reject the
    // empty strings with VALIDATION_FAILED.
    const c0 = screen.getByTestId('gradient-generator-stop-color-0') as HTMLInputElement;
    const c1 = screen.getByTestId('gradient-generator-stop-color-1') as HTMLInputElement;
    fireEvent.change(c0, { target: { value: '' } });
    fireEvent.change(c1, { target: { value: '' } });

    await user.click(screen.getByTestId('gradient-generator-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('gradient-generator-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    expect(
      screen.getByTestId('gradient-generator-output-placeholder'),
    ).toBeInTheDocument();
  });
});

describe('GradientGeneratorPage — locale parity', () => {
  it('exposes every key the page reads from tools.gradient_generator', () => {
    const block = (toolsEn as Record<string, unknown>)
      .gradient_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'type_label',
      'types',
      'angle_label',
      'shape_label',
      'shapes',
      'position_label',
      'position_placeholder',
      'position_help',
      'stops_label',
      'stops_counter',
      'stop_color_aria',
      'stop_position_aria',
      'stop_position_placeholder',
      'stop_remove_aria',
      'add_stop_cta',
      'run_cta',
      'preview_aria',
      'css_label',
    ]) {
      expect(block).toHaveProperty(k);
    }

    const types = block.types as Record<string, unknown>;
    for (const k of ['linear', 'radial', 'conic']) {
      expect(types).toHaveProperty(k);
    }

    const shapes = block.shapes as Record<string, unknown>;
    for (const k of ['circle', 'ellipse']) {
      expect(shapes).toHaveProperty(k);
    }
  });
});
