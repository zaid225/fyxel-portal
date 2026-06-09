// Smoke tests for the Fibonacci Sequence page (TOOL-math.fibonacci_sequence).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import FibonacciSequencePage from '@/pages/tools/math/fibonacci-sequence/FibonacciSequencePage';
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
  id: 'math.fibonacci_sequence', slug: 'fibonacci-sequence', category_id: 'cat_math',
  name: 'Fibonacci Sequence', description_md: 'Generate Fibonacci numbers.',
  input_type: 'form', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 40, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/math/fibonacci-sequence']}>
        <FibonacciSequencePage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('FibonacciSequencePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['math.fibonacci_sequence']).toBeDefined();
    expect(getShippedToolPage('math.fibonacci_sequence')).toBeDefined();
  });
});

describe('FibonacciSequencePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Fibonacci Sequence/i, level: 1 })).toBeInTheDocument();
  });

  it('generates the first 20 Fibonacci numbers', async () => {
    const user = userEvent.setup();
    renderPage();
    // Default count=20, start=0 — just click Generate
    await user.click(await screen.findByTestId('fib-run'));
    await waitFor(() => {
      expect(screen.getByTestId('fib-list')).toBeInTheDocument();
    }, { timeout: 2000 });
    expect(screen.getByTestId('fib-item-0').textContent).toContain('0');
    expect(screen.getByTestId('fib-item-1').textContent).toContain('1');
    expect(screen.getByTestId('fib-item-19')).toBeInTheDocument();
  });

  it('respects start_index — F(10) = 55', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('fib-count') as HTMLInputElement, { target: { value: '1' } });
    fireEvent.change(screen.getByTestId('fib-start') as HTMLInputElement, { target: { value: '10' } });
    await user.click(screen.getByTestId('fib-run'));
    await waitFor(() => {
      expect(screen.getByTestId('fib-item-0')).toBeInTheDocument();
    }, { timeout: 2000 });
    expect(screen.getByTestId('fib-item-0').textContent).toContain('55');
  });
});

describe('FibonacciSequencePage — runner contract', () => {
  it('returns the first 10 Fibonacci numbers as strings', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.fibonacci_sequence', inputs: { count: 10 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.sequence).toEqual(['0', '1', '1', '2', '3', '5', '8', '13', '21', '34']);
  });

  it('uses BigInt — F(100) is exact (no float drift)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({
      toolId: 'math.fibonacci_sequence',
      inputs: { count: 1, start_index: 100 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const seq = result.outputs.sequence as string[];
    // F(100) = 354224848179261915075
    expect(seq[0]).toBe('354224848179261915075');
  });

  it('VALIDATION_FAILED on count > 200', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.fibonacci_sequence', inputs: { count: 1000 } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('FibonacciSequencePage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).fibonacci_sequence as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'count_label', 'count_help',
      'start_label', 'start_help', 'run_cta', 'range_chip',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
