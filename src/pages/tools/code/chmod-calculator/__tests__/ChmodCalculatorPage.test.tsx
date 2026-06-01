// Smoke tests for ChmodCalculatorPage (TOOL-code.chmod_calculator).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import ChmodCalculatorPage from '@/pages/tools/code/chmod-calculator/ChmodCalculatorPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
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
  id: 'code.chmod_calculator',
  slug: 'chmod-calculator',
  category_id: 'cat_code',
  name: 'Chmod Calculator',
  description_md: 'Chmod calc.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 50,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/chmod-calculator']}>
        <ChmodCalculatorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('ChmodCalculatorPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.chmod_calculator']).toBeDefined();
    expect(getShippedToolPage('code.chmod_calculator')).toBeDefined();
    expect(findShippedToolFallback('code', 'chmod-calculator')).not.toBeNull();
    expect(findShippedToolFallback('code', 'html-minify')).not.toBeNull();
    expect(findShippedToolFallback('code', 'sql-minify')).not.toBeNull();
  });
});

describe('ChmodCalculatorPage — render + happy path', () => {
  it('default 755 input produces rwxr-xr-x + correct triplet table', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /Chmod Calculator/i, level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('chmod-output-placeholder')).toBeInTheDocument();

    // Default state.mode='755'. Just click run.
    await user.click(screen.getByTestId('chmod-run'));

    expect((await screen.findByTestId('chmod-numeric')).textContent).toBe('755');
    expect(screen.getByTestId('chmod-symbolic').textContent).toBe('rwxr-xr-x');

    // Owner: rwx (all true)
    expect(screen.getByTestId('chmod-owner-read').getAttribute('data-pass')).toBe('true');
    expect(screen.getByTestId('chmod-owner-write').getAttribute('data-pass')).toBe('true');
    expect(screen.getByTestId('chmod-owner-execute').getAttribute('data-pass')).toBe('true');
    // Group: r-x (write false)
    expect(screen.getByTestId('chmod-group-read').getAttribute('data-pass')).toBe('true');
    expect(screen.getByTestId('chmod-group-write').getAttribute('data-pass')).toBe('false');
    expect(screen.getByTestId('chmod-group-execute').getAttribute('data-pass')).toBe('true');
    // Others: r-x
    expect(screen.getByTestId('chmod-others-write').getAttribute('data-pass')).toBe('false');
  });

  it('symbolic input rwxr-xr-x produces 755 numeric output', async () => {
    const user = userEvent.setup();
    renderPage();
    const inp = (await screen.findByTestId('chmod-mode')) as HTMLInputElement;
    fireEvent.change(inp, { target: { value: 'rwxr-xr-x' } });
    await user.click(screen.getByTestId('chmod-run'));

    expect((await screen.findByTestId('chmod-numeric')).textContent).toBe('755');
    expect(screen.getByTestId('chmod-symbolic').textContent).toBe('rwxr-xr-x');
  });
});

describe('ChmodCalculatorPage — runner contracts (direct)', () => {
  it('numeric 644 → rw-r--r-- + correct triplets', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.chmod_calculator',
      inputs: { mode: '644' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.numeric).toBe('644');
    expect(result.outputs.symbolic).toBe('rw-r--r--');
    const owner = result.outputs.owner as { read: boolean; write: boolean; execute: boolean };
    expect(owner).toEqual({ read: true, write: true, execute: false });
  });

  it('numeric 4-digit prefix (0755) handled', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.chmod_calculator',
      inputs: { mode: '0755' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(result.outputs.symbolic).toBe('rwxr-xr-x');
  });

  it('garbage input → VALIDATION_FAILED or HANDLER_THREW', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.chmod_calculator',
      inputs: { mode: 'not-a-mode' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    // Runner may throw VALIDATION_FAILED or HANDLER_THREW depending on
    // the fallthrough path — both are acceptable as long as it doesn't
    // succeed silently.
    expect(['VALIDATION_FAILED', 'HANDLER_THREW']).toContain(result.errorCode);
  });

  it('missing mode → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.chmod_calculator',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('ChmodCalculatorPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).chmod_calculator as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'mode_label',
      'mode_placeholder',
      'mode_help',
      'run_cta',
      'numeric_label',
      'symbolic_label',
      'copy_numeric_aria',
      'copy_symbolic_aria',
      'class_heading',
      'read_heading',
      'write_heading',
      'execute_heading',
      'owner_label',
      'group_label',
      'others_label',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
