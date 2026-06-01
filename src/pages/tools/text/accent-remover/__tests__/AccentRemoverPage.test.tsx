// Smoke tests for the Accent Remover page (text.accent_remover).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AccentRemoverPage from '@/pages/tools/text/accent-remover/AccentRemoverPage';
import { SHIPPED_TOOL_PAGES, getShippedToolPage } from '@/pages/tools/_shipped';
import { findShippedToolFallback } from '@/pages/tools/_shipped/fallback-manifest';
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

const FIXTURE_CATEGORY: PublicCategory = {
  id: 'cat_text', slug: 'text', name: 'Text Tools', icon: 'Type',
  description: 'Text manipulation utilities.', sort_order: 10,
  is_active: true, metadata: null, tools: [],
};
const FIXTURE_TOOL: PublicTool = {
  id: 'text.accent_remover', slug: 'accent-remover', category_id: 'cat_text',
  name: 'Accent Remover', description_md: 'Strip diacritics.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 17, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/accent-remover']}>
        <AccentRemoverPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('AccentRemoverPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.accent_remover']).toBeDefined();
    expect(getShippedToolPage('text.accent_remover')).toBeDefined();
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'accent-remover')).not.toBeNull();
  });
});

describe('AccentRemoverPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /Accent Remover/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('accent-remover-output-placeholder')).toBeInTheDocument();
  });
});

describe('AccentRemoverPage — happy path', () => {
  it('strips accents from "café" → "cafe"', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('accent-remover-text'), 'café');
    await user.click(screen.getByTestId('accent-remover-run'));
    const out = await screen.findByTestId('accent-remover-output');
    expect(out).toHaveTextContent('cafe');
  });
});

describe('AccentRemoverPage — runner contracts', () => {
  it('NFKD normalizes and strips combining marks', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.accent_remover',
      inputs: { text: 'résumé café naïve' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('resume cafe naive');
  });

  it('preserves ASCII text unchanged', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.accent_remover',
      inputs: { text: 'plain ascii text 123' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.text).toBe('plain ascii text 123');
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.accent_remover', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('AccentRemoverPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).accent_remover as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'text_placeholder', 'help']) {
      expect(block).toHaveProperty(k);
    }
  });
});
