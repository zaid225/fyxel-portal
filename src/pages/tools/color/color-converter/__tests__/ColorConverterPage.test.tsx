// Smoke tests for the Color Converter page (TOOL-color.color_converter).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `color.color_converter` resolves to a
//      mapped lazy page; the registry still contains the prior 32 shipped
//      pages (sanity floor ≥ 33).
//   2. Header renders with the tool name from the shell.
//   3. Happy path: `#3b82f6` → swatch + every format row (hex / hex_upper
//      / rgb / hsl / hsv / oklch / cmyk) + luminance + duration chip.
//   4. Runner-direct hex contract: input '#3b82f6' yields hex='#3b82f6',
//      hex_upper='#3B82F6', rgb starts with 'rgb(59, 130, 246)'.
//   5. Runner-direct named-color contract: 'tomato' is NOT in the named
//      subset and so raises VALIDATION_FAILED — pins the inventory's
//      "small named subset" contract so we know which names round-trip
//      cleanly.
//   6. Runner-direct accepted-named contract: 'red' lands in the subset
//      → hex='#ff0000'.
//   7. Runner-direct rgb() string contract: 'rgb(255, 0, 0)' round-trips
//      back to '#ff0000' through the runner.
//   8. Runner-direct hsl() string contract: 'hsl(0, 100%, 50%)'
//      round-trips back to '#ff0000'.
//   9. Empty-input page error: clicking Convert with an empty color string
//      → VALIDATION_FAILED, error alert visible, placeholder still shown.
//  10. Runner-direct empty-input → VALIDATION_FAILED.
//  11. Runner-direct unparseable input → VALIDATION_FAILED (NOT
//      HANDLER_THREW — `parseColor` raises ValidationError).
//  12. Pre-first-run placeholder visible; result grid hidden.
//  13. Locale parity: `tools.color_converter` exposes every key the page
//      reads via `t(...)` (including the 7 nested `formats.*` keys).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ColorConverterPage from '@/pages/tools/color/color-converter/ColorConverterPage';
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
  id: 'color.color_converter',
  slug: 'color-converter',
  category_id: 'cat_color',
  name: 'Color Converter',
  description_md: 'Convert any CSS color across every common format.',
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
      <MemoryRouter initialEntries={['/tools/color/color-converter']}>
        <ColorConverterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('ColorConverterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['color.color_converter']).toBeDefined();
    expect(getShippedToolPage('color.color_converter')).toBeDefined();
    expect(getShippedToolPage('color.does_not_exist')).toBeUndefined();
  });

  it('opens the color-* family alongside the existing code-* + text-* + json_data-* + encoding_security-* families', () => {
    // After this ship the registry contains the prior 32 pages + this one
    // → 33 minimum. Assert >= 33 to stay forward-compatible.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(33);
    expect(SHIPPED_TOOL_PAGES['code.js_beautify']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['color.color_converter']).toBeDefined();
  });
});

describe('ColorConverterPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Color Converter/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('converts `#3b82f6` and surfaces every format row + the duration chip', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId(
      'color-converter-input',
    )) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '#3b82f6' } });

    await user.click(screen.getByTestId('color-converter-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('color-converter-hex')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    expect(screen.getByTestId('color-converter-hex').textContent).toBe('#3b82f6');
    expect(screen.getByTestId('color-converter-hex-upper').textContent).toBe(
      '#3B82F6',
    );
    expect(screen.getByTestId('color-converter-rgb').textContent).toBe(
      'rgb(59, 130, 246)',
    );
    expect(screen.getByTestId('color-converter-hsl').textContent).toMatch(
      /^hsl\(217, 91%, 60%\)$/,
    );
    expect(screen.getByTestId('color-converter-hsv')).toBeInTheDocument();
    expect(screen.getByTestId('color-converter-oklch').textContent).toMatch(
      /^oklch\(/,
    );
    expect(screen.getByTestId('color-converter-cmyk').textContent).toMatch(
      /^cmyk\(\d+%, \d+%, \d+%, \d+%\)$/,
    );
    expect(screen.getByTestId('color-converter-swatch')).toBeInTheDocument();
    expect(screen.getByTestId('color-converter-luminance').textContent).toMatch(
      /Relative luminance:/,
    );
    expect(screen.getByTestId('color-converter-duration')).toBeInTheDocument();
  });
});

describe('ColorConverterPage — runner contracts', () => {
  it('runner emits hex/hex_upper/rgb consistent with the inventory describeColor() block', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    expect(runner).toBeDefined();

    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: { color: '#3b82f6' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.hex).toBe('#3b82f6');
    expect(result.outputs.hex_upper).toBe('#3B82F6');
    expect(result.outputs.rgb).toBe('rgb(59, 130, 246)');
  });

  it('runner accepts the named-color subset (red → #ff0000)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: { color: 'red' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.hex).toBe('#ff0000');
  });

  it('runner rejects colors outside the named subset with VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    // `tomato` is a real CSS named color but is NOT in the runner's
    // curated subset — pins the "small named subset" contract.
    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: { color: 'tomato' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner round-trips rgb() function-form input through the describeColor block', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: { color: 'rgb(255, 0, 0)' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.hex).toBe('#ff0000');
  });

  it('runner round-trips hsl() function-form input through the describeColor block', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');
    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: { color: 'hsl(0, 100%, 50%)' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.hex).toBe('#ff0000');
  });
});

describe('ColorConverterPage — error contract', () => {
  it('shows an error alert when input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByTestId('color-converter-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('color-converter-error')).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    expect(
      screen.getByTestId('color-converter-output-placeholder'),
    ).toBeInTheDocument();
  });

  it('runner returns VALIDATION_FAILED when the required color input is missing', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');

    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner returns VALIDATION_FAILED (not HANDLER_THREW) on unparseable input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('color-converter-runner');

    // `parseColor` raises ValidationError → runner maps to VALIDATION_FAILED.
    const result = await runner!.run({
      toolId: 'color.color_converter',
      inputs: { color: 'not-a-real-color-string' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('ColorConverterPage — pre-first-run placeholder', () => {
  it('shows the placeholder (not the result grid) before Convert is clicked', async () => {
    renderPage();
    expect(
      await screen.findByTestId('color-converter-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('color-converter-hex')).not.toBeInTheDocument();
    expect(screen.queryByTestId('color-converter-swatch')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('color-converter-duration'),
    ).not.toBeInTheDocument();
  });
});

describe('ColorConverterPage — locale parity', () => {
  it('exposes every key the page reads from tools.color_converter', () => {
    const block = (toolsEn as Record<string, unknown>)
      .color_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'color_label',
      'color_placeholder',
      'color_help',
      'run_cta',
      'formats',
      'luminance',
      'swatch_aria',
      'copy_aria',
    ]) {
      expect(block).toHaveProperty(k);
    }

    const formats = block.formats as Record<string, unknown>;
    for (const f of ['hex', 'hex_upper', 'rgb', 'hsl', 'hsv', 'oklch', 'cmyk']) {
      expect(formats).toHaveProperty(f);
    }
    expect(Object.keys(formats)).toHaveLength(7);
  });
});
