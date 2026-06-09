// Smoke tests for the Radians/Degrees Converter page (TOOL-math.radians_degrees_converter).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RadiansDegreesConverterPage from '@/pages/tools/math/radians-degrees-converter/RadiansDegreesConverterPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US',
    ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_math', slug: 'math', name: 'Math Tools', icon: 'Calculator',
  description: 'Math calculators and unit converters.',
  sort_order: 40, is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'math.radians_degrees_converter', slug: 'radians-degrees-converter', category_id: 'cat_math',
  name: 'Radians ↔ Degrees Converter', description_md: 'Convert between angle units.',
  input_type: 'form', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 40, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/math/radians-degrees-converter']}>
        <RadiansDegreesConverterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined }, configurable: true,
    });
  }
});

describe('RadiansDegreesConverterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['math.radians_degrees_converter']).toBeDefined();
    expect(getShippedToolPage('math.radians_degrees_converter')).toBeDefined();
  });
});

describe('RadiansDegreesConverterPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Radians.+Degrees Converter/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('converts 45° → ~0.785 rad with default settings', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('rad-deg-run'));
    await waitFor(() => {
      expect(screen.getByTestId('rad-deg-degrees')).toBeInTheDocument();
    }, { timeout: 2000 });
    expect(screen.getByTestId('rad-deg-degrees').textContent).toContain('45');
    expect(screen.getByTestId('rad-deg-radians').textContent).toMatch(/0\.785/);
    expect(screen.getByTestId('rad-deg-sin')).toBeInTheDocument();
  });

  it('shows error on non-numeric input', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('rad-deg-value') as HTMLInputElement, {
      target: { value: 'not a number' },
    });
    await user.click(screen.getByTestId('rad-deg-run'));
    await waitFor(() => {
      expect(screen.getByTestId('rad-deg-error')).toBeInTheDocument();
    }, { timeout: 2000 });
  });
});

describe('RadiansDegreesConverterPage — runner contract', () => {
  it('converts 180° → π radians', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({
      toolId: 'math.radians_degrees_converter',
      inputs: { value: 180, from: 'degrees' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.degrees).toBe(180);
    // π ≈ 3.141593 (rounded to 6 places)
    expect(result.outputs.radians).toBeCloseTo(Math.PI, 5);
  });

  it('converts π/2 rad → 90°', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({
      toolId: 'math.radians_degrees_converter',
      inputs: { value: Math.PI / 2, from: 'radians' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.degrees).toBeCloseTo(90, 4);
    // cos(π/2) ≈ 0; sin(π/2) ≈ 1
    expect(result.outputs.sin).toBeCloseTo(1, 4);
    expect(result.outputs.cos).toBeCloseTo(0, 4);
  });

  it('VALIDATION_FAILED on invalid `from` unit', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({
      toolId: 'math.radians_degrees_converter',
      inputs: { value: 1, from: 'gradians' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('RadiansDegreesConverterPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).radians_degrees_converter as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'value_label', 'from_label', 'from_options',
      'swap_aria', 'run_cta', 'degrees_label', 'radians_label', 'trig_label',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
