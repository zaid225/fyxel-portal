// Smoke tests for the QR Code Generator page (TOOL-generators.qr_code_generator).
//
// What this pins
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: `generators.qr_code_generator` resolves; total
//      shipped count floor ≥ 41 (40 prior + this one).
//   2. Fallback manifest resolves `/tools/generators/qr-code-generator` → the
//      new Generators category fixture (first tool in the family, pins the
//      new CATEGORY_META row).
//   3. Prior-category fallbacks still resolve (svg, css, color, code) — pins
//      no regression on the CATEGORY_META map.
//   4. Header renders the tool name supplied by the shell.
//   5. Pre-first-run placeholder visible AND preview/error absent.
//   6. Happy path: paste text → run → `<img>` preview + size chip + ECC chip
//      + byte-size chip + duration chip + download anchor visible.
//   7. Runner-direct contracts: defaults, ECC override, size clamp, invalid
//      hex fallback, missing-text VALIDATION_FAILED.
//   8. Error path: empty input → destructive Alert + placeholder retained,
//      no preview leak.
//   9. Locale parity: every key the page reads exists in tools.qr_code_generator.

import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import QrCodeGeneratorPage from '@/pages/tools/generators/qr-code-generator/QrCodeGeneratorPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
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
  id: 'cat_generators',
  slug: 'generators',
  name: 'Generators',
  icon: 'Sparkles',
  description: 'QR codes, barcodes, random data, placeholder images, and tabular generators.',
  sort_order: 70,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'generators.qr_code_generator',
  slug: 'qr-code-generator',
  category_id: 'cat_generators',
  name: 'QR Code Generator',
  description_md:
    'Generate a downloadable QR code PNG for any URL, plain text, vCard, or Wi-Fi config string.',
  input_type: 'form',
  output_type: 'image',
  plan_gate: 'free',
  metadata: null,
  sort_order: 70,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/generators/qr-code-generator']}>
        <QrCodeGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('QrCodeGeneratorPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(SHIPPED_TOOL_PAGES['generators.qr_code_generator']).toBeDefined();
    expect(getShippedToolPage('generators.qr_code_generator')).toBeDefined();
    expect(getShippedToolPage('generators.does_not_exist')).toBeUndefined();
  });

  it('shipped count floor advanced to 41 with this ship', () => {
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(41);
  });

  it('fallback manifest resolves generators/qr-code-generator via the new Generators row', () => {
    const fallback = findShippedToolFallback('generators', 'qr-code-generator');
    expect(fallback).not.toBeNull();
    expect(fallback?.tool.id).toBe('generators.qr_code_generator');
    expect(fallback?.tool.name).toBe('QR Code Generator');
    expect(fallback?.category.slug).toBe('generators');
    expect(fallback?.category.id).toBe('cat_generators');
  });

  it('fallback manifest still resolves prior shipped pages (prior categories untouched)', () => {
    expect(findShippedToolFallback('svg', 'svg-to-png')).not.toBeNull();
    expect(findShippedToolFallback('svg', 'svg-optimize')).not.toBeNull();
    expect(findShippedToolFallback('css', 'gradient-generator')).not.toBeNull();
    expect(findShippedToolFallback('color', 'color-converter')).not.toBeNull();
    expect(findShippedToolFallback('code', 'yaml-formatter')).not.toBeNull();
  });
});

describe('QrCodeGeneratorPage — render', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: /QR Code Generator/i, level: 1 }),
    ).toBeInTheDocument();
  });

  it('shows the input placeholder before the first run', () => {
    renderPage();
    expect(screen.getByTestId('qr-code-output-placeholder')).toBeInTheDocument();
    expect(screen.queryByTestId('qr-code-preview')).not.toBeInTheDocument();
    expect(screen.queryByTestId('qr-code-error')).not.toBeInTheDocument();
  });
});

describe('QrCodeGeneratorPage — happy path', () => {
  it('renders the PNG preview, size chip, ECC chip, byte-size, duration, and download link', async () => {
    const user = userEvent.setup();
    renderPage();

    const input = (await screen.findByTestId('qr-code-input')) as HTMLTextAreaElement;
    fireEvent.change(input, { target: { value: 'https://nexvert.dev' } });

    await user.click(screen.getByTestId('qr-code-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('qr-code-preview')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    const preview = screen.getByTestId('qr-code-preview') as HTMLImageElement;
    expect(preview.src.startsWith('data:image/png;base64,')).toBe(true);

    // Default size=256 → chip uses i18n `size_chip` template `{{size}}×{{size}} px`.
    expect(screen.getByTestId('qr-code-size-chip').textContent).toContain('256');
    expect(screen.getByTestId('qr-code-ecc-chip').textContent).toContain('M');
    expect(screen.getByTestId('qr-code-bytes')).toBeInTheDocument();
    expect(screen.getByTestId('qr-code-duration')).toBeInTheDocument();

    const download = screen.getByTestId('qr-code-download') as HTMLAnchorElement;
    expect(download.getAttribute('href')?.startsWith('data:image/png;base64,')).toBe(true);
    expect(download.getAttribute('download')).toBe('qr-code.png');
  });
});

describe('QrCodeGeneratorPage — runner contract (direct)', () => {
  it('runner returns defaults when only text is supplied', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'hello' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.size).toBe(256);
    expect(result.outputs.error_correction).toBe('M');
    expect(result.outputs.margin).toBe(4);
    expect(result.outputs.color_dark).toBe('#000000');
    expect(result.outputs.color_light).toBe('#ffffff');
    expect(typeof result.outputs.png_data_url).toBe('string');
    expect((result.outputs.png_data_url as string).startsWith('data:image/png;base64,')).toBe(
      true,
    );
    expect((result.outputs.byte_size as number) > 0).toBe(true);
  });

  it('runner honors size=512 and ECC=H', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'X', size: 512, error_correction: 'H' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.size).toBe(512);
    expect(result.outputs.error_correction).toBe('H');
  });

  it('runner clamps absurd size into supported range', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'X', size: 99999 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.size).toBe(2048);
  });

  it('runner falls back to default colors on invalid hex input', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: 'X', color_dark: 'not-a-color', color_light: 'oops' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.color_dark).toBe('#000000');
    expect(result.outputs.color_light).toBe('#ffffff');
  });

  it('runner returns VALIDATION_FAILED when text is missing', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      inputs: {},
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });

  it('runner returns VALIDATION_FAILED on empty text string', async () => {
    const { generatorsRunner } = await import('@/lib/runners/generators-runner');
    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      inputs: { text: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('QrCodeGeneratorPage — error path', () => {
  it('shows a destructive alert when the text input is empty', async () => {
    const user = userEvent.setup();
    renderPage();

    // Leave the textarea empty — runner raises VALIDATION_FAILED.
    await user.click(screen.getByTestId('qr-code-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('qr-code-error')).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    // Output panel stays in placeholder state — no preview leak.
    expect(screen.queryByTestId('qr-code-preview')).not.toBeInTheDocument();
    expect(screen.getByTestId('qr-code-output-placeholder')).toBeInTheDocument();
  });
});

describe('QrCodeGeneratorPage — locale parity', () => {
  it('every key the page reads exists in tools.qr_code_generator', () => {
    const block = (toolsEn as Record<string, unknown>)['qr_code_generator'];
    expect(block && typeof block === 'object').toBe(true);
    const b = block as Record<string, unknown>;
    const leafKeys = [
      'title',
      'description',
      'text_label',
      'text_placeholder',
      'text_help',
      'size_label',
      'size_help',
      'ecc_label',
      'ecc_help',
      'color_dark_label',
      'color_dark_help',
      'color_light_label',
      'color_light_help',
      'run_cta',
      'preview_aria',
      'download_cta',
      'size_chip',
      'ecc_chip',
      'bytes',
    ];
    for (const k of leafKeys) {
      expect(typeof b[k]).toBe('string');
    }
    const sizeOpts = b['size_options'];
    expect(sizeOpts && typeof sizeOpts === 'object').toBe(true);
    const so = sizeOpts as Record<string, unknown>;
    for (const opt of ['128', '256', '512', '1024']) {
      expect(typeof so[opt]).toBe('string');
    }
    const eccOpts = b['ecc_options'];
    expect(eccOpts && typeof eccOpts === 'object').toBe(true);
    const eo = eccOpts as Record<string, unknown>;
    for (const opt of ['L', 'M', 'Q', 'H']) {
      expect(typeof eo[opt]).toBe('string');
    }
  });
});
