// Smoke tests for the JSON-LD Validator page (TOOL-seo.jsonld_validator).
//
// Pins
//   1. Registry mapping.
//   2. Header renders.
//   3. Default sample (valid Article) → verdict "valid".
//   4. Bad JSON → "invalid" with error finding.
//   5. Missing required prop (Article without headline) → "invalid" with error.
//   6. HTML input with embedded <script type="application/ld+json"> → finds blocks.
//   7. @graph unwrap.
//   8. Locale parity.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

// ToolPageShell renders <FavoriteButton> which calls useAuth() from Clerk.
// Mock the Clerk hooks to anonymous state so the page renders standalone.
vi.mock('@clerk/clerk-react', () => ({
  useAuth: () => ({ isSignedIn: false, isLoaded: true, userId: null }),
  useUser: () => ({ isSignedIn: false, isLoaded: true, user: null }),
}));

import JsonldValidatorPage from '@/pages/tools/seo/jsonld-validator/JsonldValidatorPage';
import { SHIPPED_TOOL_PAGES } from '@/pages/tools/_shipped';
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

const CAT: PublicCategory = { id: 'c', slug: 'seo', name: 'SEO', icon: 'Search', description: '', sort_order: 1, is_active: true, metadata: null, tools: [] };
const TOOL: PublicTool = { id: 'seo.jsonld_validator', slug: 'jsonld-validator', category_id: 'c', name: 'JSON-LD Schema Validator', description_md: '', input_type: 'form', output_type: 'text', plan_gate: 'free', metadata: null, sort_order: 1, is_active: true };
CAT.tools = [TOOL];

function renderPage() {
  return render(
    <I18nextProvider i18n={makeI18n()}>
      <MemoryRouter initialEntries={['/tools/seo/jsonld-validator']}>
        <JsonldValidatorPage category={CAT} tool={TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeAll(() => {
  if (typeof navigator !== 'undefined' && !('clipboard' in navigator)) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => undefined }, configurable: true });
  }
});

describe('JsonldValidatorPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['seo.jsonld_validator']).toBeDefined();
  });
});

describe('JsonldValidatorPage — page contract', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /JSON-LD/i, level: 1 })).toBeInTheDocument();
  });

  it('validates the default sample as valid', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByTestId('jsonld-validator-run'));
    await waitFor(() => expect(screen.getByTestId('jsonld-validator-verdict')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByTestId('jsonld-validator-verdict').getAttribute('data-is-valid')).toBe('true');
  });

  it('shows error verdict for invalid JSON', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('jsonld-validator-input') as HTMLTextAreaElement, {
      target: { value: '{ not valid json' },
    });
    await user.click(screen.getByTestId('jsonld-validator-run'));
    await waitFor(() => expect(screen.getByTestId('jsonld-validator-verdict')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByTestId('jsonld-validator-verdict').getAttribute('data-is-valid')).toBe('false');
  });

  it('flags missing required headline on Article', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByTestId('jsonld-validator-input') as HTMLTextAreaElement, {
      target: { value: JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article' }) },
    });
    await user.click(screen.getByTestId('jsonld-validator-run'));
    await waitFor(() => expect(screen.getByTestId('jsonld-validator-verdict')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.getByTestId('jsonld-validator-verdict').getAttribute('data-is-valid')).toBe('false');
    expect(screen.getByTestId('jsonld-validator-findings')).toBeInTheDocument();
  });
});

describe('JsonldValidatorPage — runner contract', () => {
  it('valid Article JSON-LD → ok=true with 0 errors', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('seo-runner');
    const result = await r!.run({
      toolId: 'seo.jsonld_validator',
      inputs: {
        input: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: 'Test',
          author: { '@type': 'Person', name: 'Ada' },
          datePublished: '2026-01-01',
        }),
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const summary = result.outputs.summary as { errors: number; warnings: number; info: number };
    expect(summary.errors).toBe(0);
  });

  it('missing @context surfaces as an error finding', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('seo-runner');
    const result = await r!.run({
      toolId: 'seo.jsonld_validator',
      inputs: { input: JSON.stringify({ '@type': 'Article', headline: 'x', author: { name: 'a' }, datePublished: '2026-01-01' }) },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const summary = result.outputs.summary as { errors: number };
    expect(summary.errors).toBeGreaterThan(0);
  });

  it('extracts JSON-LD blocks from HTML input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('seo-runner');
    const html = `<!DOCTYPE html><html><head>
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","name":"x","url":"https://example.com"}</script>
    </head></html>`;
    const result = await r!.run({ toolId: 'seo.jsonld_validator', inputs: { input: html } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.source).toBe('html');
    expect(result.outputs.block_count).toBe(1);
  });

  it('handles @graph wrapper correctly', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('seo-runner');
    const result = await r!.run({
      toolId: 'seo.jsonld_validator',
      inputs: {
        input: JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'Organization', name: 'ACME', url: 'https://acme.test' },
            { '@type': 'WebSite', name: 'ACME', url: 'https://acme.test' },
          ],
        }),
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    const summary = result.outputs.summary as { errors: number };
    expect(summary.errors).toBe(0);
  });

  it('VALIDATION_FAILED on empty input', async () => {
    const { getRunner } = await import('@/lib/runners');
    const r = getRunner('seo-runner');
    const result = await r!.run({ toolId: 'seo.jsonld_validator', inputs: { input: '' } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('JsonldValidatorPage — locale parity', () => {
  it('exposes all keys the page reads', () => {
    const block = (toolsEn as Record<string, unknown>).jsonld_validator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title', 'description', 'input_label', 'input_placeholder', 'input_help', 'run_cta',
      'verdict_valid', 'verdict_invalid', 'source_chip',
      'errors_chip', 'warnings_chip', 'info_chip',
      'findings_heading', 'no_findings',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
