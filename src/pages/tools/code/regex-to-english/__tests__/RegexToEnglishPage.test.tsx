// Smoke tests for RegexToEnglishPage (TOOL-code.regex_to_english).
import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import RegexToEnglishPage from '@/pages/tools/code/regex-to-english/RegexToEnglishPage';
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
  id: 'code.regex_to_english',
  slug: 'regex-to-english',
  category_id: 'cat_code',
  name: 'Regex to Plain English',
  description_md: 'Regex translator.',
  input_type: 'text',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 82,
  is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/code/regex-to-english']}>
        <RegexToEnglishPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('RegexToEnglishPage — registry', () => {
  it('is registered + fallback resolves + prior fallbacks no regression', () => {
    expect(SHIPPED_TOOL_PAGES['code.regex_to_english']).toBeDefined();
    expect(getShippedToolPage('code.regex_to_english')).toBeDefined();
    expect(findShippedToolFallback('code', 'regex-to-english')).not.toBeNull();
    expect(findShippedToolFallback('code', 'code-diff')).not.toBeNull();
  });
});

describe('RegexToEnglishPage — render + happy path', () => {
  it('explains ^\\d+$ as Start + Digit + End', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByTestId('regex-to-english-output-placeholder')).toBeInTheDocument();

    const inp = (await screen.findByTestId('regex-to-english-input')) as HTMLInputElement;
    fireEvent.change(inp, { target: { value: '^\\d+$' } });
    await user.click(screen.getByTestId('regex-to-english-run'));

    const expl = await screen.findByTestId('regex-to-english-explanation');
    expect(expl.textContent?.toLowerCase()).toContain('start');
    expect(expl.textContent?.toLowerCase()).toContain('digit');
    expect(expl.textContent?.toLowerCase()).toContain('end');
  });
});

describe('RegexToEnglishPage — runner contracts (direct)', () => {
  it('breaks down a regex into parts', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.regex_to_english',
      inputs: { regex: '^\\w+$' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok');
    expect(typeof result.outputs.explanation).toBe('string');
    expect(Array.isArray(result.outputs.parts)).toBe(true);
    expect((result.outputs.parts as string[]).length).toBeGreaterThan(0);
  });

  it('invalid regex → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.regex_to_english',
      inputs: { regex: '(unclosed' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('missing regex → VALIDATION_FAILED', async () => {
    const { codeRunner } = await import('@/lib/runners/code-runner');
    const result = await codeRunner.run({
      toolId: 'code.regex_to_english',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected fail');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('RegexToEnglishPage — locale parity', () => {
  it('every key the page reads exists', () => {
    const b = (toolsEn as Record<string, unknown>).regex_to_english as Record<string, unknown>;
    for (const k of [
      'title',
      'description',
      'regex_label',
      'regex_placeholder',
      'regex_help',
      'run_cta',
      'parts_heading',
      'copy_cta',
      'parts_chip',
    ]) {
      expect(typeof b[k]).toBe('string');
    }
  });
});
