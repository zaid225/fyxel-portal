// Smoke tests for the String Escape page (TOOL-encoding_security.string_escape).

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import StringEscapePage from '@/pages/tools/encoding-security/string-escape/StringEscapePage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

function makeI18n(): I18nInstance {
  const i18n = i18next.createInstance();
  void i18n.use(ICU).use(initReactI18next).init({
    lng: 'en-US', fallbackLng: 'en-US', ns: ['tools'], defaultNS: 'tools',
    resources: { 'en-US': { tools: toolsEn } },
    interpolation: { escapeValue: false }, react: { useSuspense: false },
  });
  return i18n;
}

const CAT: PublicCategory = {
  id: 'cat_es', slug: 'encoding-security', name: 'Encoding & Security', icon: 'Lock',
  description: '', sort_order: 50, is_active: true, metadata: null, tools: [],
};
const TOOL: PublicTool = {
  id: 'encoding_security.string_escape', slug: 'string-escape', category_id: 'cat_es',
  name: 'String Escape', description_md: '', input_type: 'form', output_type: 'text',
  plan_gate: 'free', metadata: null, sort_order: 50, is_active: true,
};
CAT.tools = [TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/encoding-security/string-escape']}>
        <StringEscapePage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('StringEscapePage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['encoding_security.string_escape']).toBeDefined();
    expect(getShippedToolPage('encoding_security.string_escape')).toBeDefined();
  });
});

describe('StringEscapePage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /String Escape/i, level: 1 })).toBeInTheDocument();
  });

  it('JSON-escapes a string with newlines + quotes', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('string-escape-text') as HTMLTextAreaElement, {
      target: { value: 'hello\n"world"' },
    });
    await user.click(screen.getByTestId('string-escape-run'));
    await waitFor(() => expect(screen.getByTestId('string-escape-output')).toBeInTheDocument(), { timeout: 2000 });
    const out = screen.getByTestId('string-escape-output').textContent ?? '';
    expect(out).toContain('\\n');
    expect(out).toContain('\\"');
  });
});

describe('StringEscapePage — runner contract', () => {
  it('escapes JSON format', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('encoding_security-runner');
    const result = await r!.run({ toolId: 'encoding_security.string_escape', inputs: { text: 'a\tb', format: 'json', mode: 'escape' } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(typeof (result.outputs as { text: string }).text).toBe('string');
  });
});

describe('StringEscapePage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).string_escape as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'format_label', 'mode_label', 'run_cta']) {
      expect(block).toHaveProperty(k);
    }
  });
});
