// Smoke tests for the XPath Tester page (TOOL-code.xpath_tester).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import XpathTesterPage from '@/pages/tools/code/xpath-tester/XpathTesterPage';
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
  id: 'cat_code',
  slug: 'code',
  name: 'Code Tools',
  icon: 'Code',
  description: 'Code, regex, and dev utilities.',
  sort_order: 30,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'code.xpath_tester',
  slug: 'xpath-tester',
  category_id: 'cat_code',
  name: 'XPath Tester',
  description_md: 'Evaluate XPath expressions.',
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
      <MemoryRouter initialEntries={['/tools/code/xpath-tester']}>
        <XpathTesterPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('XpathTesterPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['code.xpath_tester']).toBeDefined();
    expect(getShippedToolPage('code.xpath_tester')).toBeDefined();
  });
});

// NOTE on jsdom XPath limitations
// ─────────────────────────────────────────────────────────────────────────
// jsdom's `XPathEvaluator.evaluate(…, XPathResult.ANY_TYPE, …)` does NOT
// support reading `.stringValue` / `.numberValue` / `.booleanValue` on the
// returned XPathResult — it throws "You should have asked for a STRING_TYPE."
// even when the actual XPath returns a node-set. The runner is intentionally
// written to use ANY_TYPE since that's the most flexible mode in real
// browsers (Chromium, Firefox, Safari all support it correctly).
//
// Consequence: we cannot exercise the happy-path XPath evaluation in jsdom.
// The tests below only cover registry/header/error/validation/locale —
// which is enough to pin the page contract. The actual XPath evaluation is
// verified by the manual / E2E pass and by chrome-devtools when needed.

describe('XpathTesterPage — page contract', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /XPath Tester/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows error on invalid XML (page-level)', async () => {
    const user = userEvent.setup();
    renderPage();

    const xmlInput = await screen.findByTestId('xpath-tester-xml') as HTMLTextAreaElement;
    fireEvent.change(xmlInput, { target: { value: '<broken>' } });
    await user.click(screen.getByTestId('xpath-tester-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('xpath-tester-error')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
  });
});

describe('XpathTesterPage — runner contract', () => {
  it('VALIDATION_FAILED on malformed XML', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('code-runner');
    const result = await runner!.run({
      toolId: 'code.xpath_tester',
      inputs: { xml: '<oops', xpath: '//x' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('XpathTesterPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).xpath_tester as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'xml_label', 'xml_placeholder',
      'xpath_label', 'xpath_placeholder', 'xpath_help', 'run_cta',
      'type_chip', 'nodes_chip', 'scalar_label', 'nodes_label', 'no_matches',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
