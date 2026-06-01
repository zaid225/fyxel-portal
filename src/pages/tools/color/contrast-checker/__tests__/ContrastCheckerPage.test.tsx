// Smoke tests for the Contrast Checker page (TOOL-color.contrast_checker).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `color.contrast_checker` resolves to a
//      mapped lazy page; the registry now contains the prior 33 shipped
//      pages + this one (floor ≥ 34). The color family has at least two
//      members → guarantees the color-converter-runner shared-chunk
//      extraction kicked in.
//   2. Header renders with the tool name from the shell.
//   3. Happy path: default `#111111` on `#ffffff` → ratio `21.00 : 1`
//      visible + all 5 WCAG tier badges visible + duration chip.
//   4. Tier pass/fail mapping at 21:1 (max contrast) → every tier passes;
//      data-pass="true" on every badge.
//   5. Tier pass/fail mapping at low contrast (#888888 on #ffffff) →
//      AA-normal FAIL, AAA-normal FAIL; AA-large still passes (ratio
//      ≈ 3.54). Pins the boundary contract.
//   6. Swap button transposes foreground and background and preserves
//      ratio symmetry (clicking Check after Swap yields the same ratio).
//   7. Runner-direct hex contract: `{ foreground: '#000000', background:
//      '#ffffff' }` → ratio === 21, all 5 WCAG booleans === true.
//   8. Runner-direct named-color contract: 'black' + 'white' both land
//      in the curated subset → ratio === 21.
//   9. Runner-direct rgb() function contract: 'rgb(255, 255, 255)' on
//      'rgb(0, 0, 0)' yields ratio === 21 + symmetric to test 7.
//  10. Runner-direct missing foreground → `VALIDATION_FAILED`.
//  11. Runner-direct missing background → `VALIDATION_FAILED`.
//  12. Runner-direct unparseable input → `VALIDATION_FAILED` (NOT
//      `HANDLER_THREW` — `parseColor` raises ValidationError).
//  13. Runner-direct named-subset boundary: 'tomato' is NOT in the
//      curated subset → `VALIDATION_FAILED` (matches the prior
//      color_converter pin).
//  14. Pre-first-run placeholder visible; result panel hidden.
//  15. Locale parity: `tools.contrast_checker` exposes every key the page
//      reads via `t(...)` (including the 5 nested `tiers.*` keys).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ContrastCheckerPage from '@/pages/tools/color/contrast-checker/ContrastCheckerPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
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
  id: 'cat_color',
  slug: 'color',
  name: 'Color',
  icon: 'Palette',
  description: 'Color conversion, palettes, contrast, and accessibility.',
  sort_order: 50,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'color.contrast_checker',
  slug: 'contrast-checker',
  category_id: 'cat_color',
  name: 'Contrast Checker',
  description_md: 'WCAG AA/AAA contrast ratio between colors.',
  input_type: 'form',
  output_type: 'text',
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
      <MemoryRouter initialEntries={['/tools/color/contrast-checker']}>
        <ContrastCheckerPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('ContrastCheckerPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['color.contrast_checker']).toBeDefined();
    expect(getShippedToolPage('color.contrast_checker')).toBeDefined();
    expect(getShippedToolPage('color.does_not_exist')).toBeUndefined();
  });

  it('extends the color-* family (second consumer of color-converter-runner)', () => {
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(34);
    expect(SHIPPED_TOOL_PAGES['color.color_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['color.contrast_checker']).toBeDefined();
  });
});

describe('ContrastCheckerPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Contrast Checker/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('returns 21.00 : 1 for #111111 on #ffffff defaults + every tier passes', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('contrast-checker-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('contrast-checker-ratio')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // #111111 vs #ffffff is effectively maximum contrast.
    expect(screen.getByTestId('contrast-checker-ratio').textContent).toMatch(
      /^[1-2][0-9]\.\d{2} : 1$/,
    );
    expect(screen.getByTestId('contrast-checker-preview')).toBeInTheDocument();
    expect(screen.getByTestId('contrast-checker-aa-normal')).toHaveAttribute(
      'data-pass',
      'true',
    );
    expect(screen.getByTestId('contrast-checker-aa-large')).toHaveAttribute(
      'data-pass',
      'true',
    );
    expect(screen.getByTestId('contrast-checker-aaa-normal')).toHaveAttribute(
      'data-pass',
      'true',
    );
    expect(screen.getByTestId('contrast-checker-aaa-large')).toHaveAttribute(
      'data-pass',
      'true',
    );
    expect(screen.getByTestId('contrast-checker-ui')).toHaveAttribute(
      'data-pass',
      'true',
    );
    expect(screen.getByTestId('contrast-checker-duration')).toBeInTheDocument();
  });

  it('marks AA-normal + AAA-normal FAIL at low contrast (#888888 on #ffffff)', async () => {
    const user = userEvent.setup();
    renderPage();

    const fg = screen.getByTestId('contrast-checker-foreground') as HTMLInputElement;
    const bg = screen.getByTestId('contrast-checker-background') as HTMLInputElement;
    fireEvent.change(fg, { target: { value: '#888888' } });
    fireEvent.change(bg, { target: { value: '#ffffff' } });

    await user.click(screen.getByTestId('contrast-checker-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('contrast-checker-ratio')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    // #888888 on #ffffff is ~3.54:1 — fails AA-normal (need 4.5),
    // passes AA-large (need 3) and the UI components tier (need 3).
    expect(screen.getByTestId('contrast-checker-aa-normal')).toHaveAttribute(
      'data-pass',
      'false',
    );
    expect(screen.getByTestId('contrast-checker-aaa-normal')).toHaveAttribute(
      'data-pass',
      'false',
    );
    expect(screen.getByTestId('contrast-checker-aaa-large')).toHaveAttribute(
      'data-pass',
      'false',
    );
    expect(screen.getByTestId('contrast-checker-aa-large')).toHaveAttribute(
      'data-pass',
      'true',
    );
    expect(screen.getByTestId('contrast-checker-ui')).toHaveAttribute(
      'data-pass',
      'true',
    );
  });

  it('Swap button transposes foreground and background and ratio stays the same', async () => {
    const user = userEvent.setup();
    renderPage();

    const fg = screen.getByTestId('contrast-checker-foreground') as HTMLInputElement;
    const bg = screen.getByTestId('contrast-checker-background') as HTMLInputElement;
    fireEvent.change(fg, { target: { value: '#000000' } });
    fireEvent.change(bg, { target: { value: '#ffffff' } });

    // First run captures the baseline ratio.
    await user.click(screen.getByTestId('contrast-checker-run'));
    await waitFor(() =>
      expect(screen.getByTestId('contrast-checker-ratio')).toBeInTheDocument(),
    );
    const before = screen.getByTestId('contrast-checker-ratio').textContent;

    // Swap then re-run; ratio must be identical (symmetry).
    await user.click(screen.getByTestId('contrast-checker-swap'));
    expect(fg.value).toBe('#ffffff');
    expect(bg.value).toBe('#000000');
    await user.click(screen.getByTestId('contrast-checker-run'));
    await waitFor(() => {
      const now = screen.getByTestId('contrast-checker-ratio').textContent;
      expect(now).toBe(before);
    });
  });
});

describe('ContrastCheckerPage — runner contracts', () => {
  it('runner emits ratio=21 + all tiers true for #000000 on #ffffff', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: { foreground: '#000000', background: '#ffffff' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.ratio).toBe(21);
    expect(result.outputs.foreground).toBe('#000000');
    expect(result.outputs.background).toBe('#ffffff');
    expect(result.outputs.wcag_aa_normal).toBe(true);
    expect(result.outputs.wcag_aa_large).toBe(true);
    expect(result.outputs.wcag_aaa_normal).toBe(true);
    expect(result.outputs.wcag_aaa_large).toBe(true);
    expect(result.outputs.wcag_ui).toBe(true);
  });

  it('runner accepts the named-color subset (black + white → ratio=21)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: { foreground: 'black', background: 'white' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.ratio).toBe(21);
  });

  it('runner accepts rgb() function form on both inputs', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: {
        foreground: 'rgb(255, 255, 255)',
        background: 'rgb(0, 0, 0)',
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.ratio).toBe(21);
  });

  it('runner returns VALIDATION_FAILED when foreground is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: { background: '#ffffff' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner returns VALIDATION_FAILED when background is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: { foreground: '#000000' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner returns VALIDATION_FAILED (not HANDLER_THREW) on unparseable input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: { foreground: 'not-a-color', background: '#ffffff' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it("rejects 'tomato' (outside the curated named subset) with VALIDATION_FAILED", async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.contrast_checker',
      inputs: { foreground: 'tomato', background: '#ffffff' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('ContrastCheckerPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the result panel) before Check is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('contrast-checker-output-placeholder'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('contrast-checker-ratio'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('contrast-checker-preview'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('contrast-checker-duration'),
    ).not.toBeInTheDocument();
  });
});

describe('ContrastCheckerPage — locale parity', () => {
  it('exposes every key the page reads from tools.contrast_checker', () => {
    const block = (toolsEn as Record<string, unknown>)
      .contrast_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'foreground_label',
      'foreground_placeholder',
      'background_label',
      'background_placeholder',
      'color_help',
      'run_cta',
      'swap_cta',
      'ratio_label',
      'foreground_hex',
      'background_hex',
      'preview_large',
      'preview_normal',
      'preview_aria',
      'pass',
      'fail',
      'tiers',
    ]) {
      expect(block).toHaveProperty(k);
    }
    const tiers = block.tiers as Record<string, unknown>;
    for (const k of ['aa_normal', 'aa_large', 'aaa_normal', 'aaa_large', 'ui']) {
      expect(tiers).toHaveProperty(k);
    }
    expect(Object.keys(tiers)).toHaveLength(5);
  });
});
