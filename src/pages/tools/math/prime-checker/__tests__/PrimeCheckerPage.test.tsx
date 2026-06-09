// Smoke tests for the Prime Checker page (TOOL-math.prime_checker).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import PrimeCheckerPage from '@/pages/tools/math/prime-checker/PrimeCheckerPage';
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
  id: 'math.prime_checker', slug: 'prime-checker', category_id: 'cat_math',
  name: 'Prime Checker', description_md: 'Check primality.',
  input_type: 'form', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 40, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/math/prime-checker']}>
        <PrimeCheckerPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('PrimeCheckerPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['math.prime_checker']).toBeDefined();
    expect(getShippedToolPage('math.prime_checker')).toBeDefined();
  });
});

describe('PrimeCheckerPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Prime Checker/i, level: 1 })).toBeInTheDocument();
  });

  it('identifies 17 as prime', async () => {
    const user = userEvent.setup();
    renderPage();
    // Default value '17' is already in the input — just click Check
    await user.click(await screen.findByTestId('prime-checker-run'));
    await waitFor(() => {
      expect(screen.getByTestId('prime-checker-verdict')).toBeInTheDocument();
    }, { timeout: 2000 });
    const verdict = screen.getByTestId('prime-checker-verdict');
    expect(verdict.getAttribute('data-is-prime')).toBe('true');
    expect(screen.getByTestId('prime-checker-next')).toBeInTheDocument();
    expect(screen.getByTestId('prime-checker-prev')).toBeInTheDocument();
  });

  it('identifies 12 as composite and shows factors', async () => {
    const user = userEvent.setup();
    renderPage();
    const input = await screen.findByTestId('prime-checker-number') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12' } });
    await user.click(screen.getByTestId('prime-checker-run'));
    await waitFor(() => {
      expect(screen.getByTestId('prime-checker-verdict')).toBeInTheDocument();
    }, { timeout: 2000 });
    expect(screen.getByTestId('prime-checker-verdict').getAttribute('data-is-prime')).toBe('false');
    expect(screen.getByTestId('prime-checker-factors')).toBeInTheDocument();
  });
});

describe('PrimeCheckerPage — runner contract', () => {
  it('returns is_prime=true for 7', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.prime_checker', inputs: { number: 7 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.is_prime).toBe(true);
    expect(result.outputs.next_prime).toBe(11);
    expect(result.outputs.previous_prime).toBe(5);
  });

  it('returns is_prime=false + factors for 100', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.prime_checker', inputs: { number: 100 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.is_prime).toBe(false);
    expect(result.outputs.factors).toEqual([2, 2, 5, 5]);
  });

  it('VALIDATION_FAILED on non-integer', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.prime_checker', inputs: { number: 3.14 } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('returns is_prime=false for 1 (boundary)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('math-runner');
    const result = await r!.run({ toolId: 'math.prime_checker', inputs: { number: 1 } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.is_prime).toBe(false);
  });
});

describe('PrimeCheckerPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).prime_checker as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'number_label', 'number_placeholder', 'help', 'run_cta',
      'verdict_prime', 'verdict_not_prime', 'prev_label', 'next_label', 'factors_label',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
