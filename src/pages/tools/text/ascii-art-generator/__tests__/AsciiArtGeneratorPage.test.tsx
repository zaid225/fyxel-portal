// Smoke tests for the ASCII Art Generator page (TOOL-text.ascii_art_generator).

import { describe, it, expect, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import AsciiArtGeneratorPage from '@/pages/tools/text/ascii-art-generator/AsciiArtGeneratorPage';
import { SHIPPED_TOOL_PAGES, SHIPPED_TOOL_COUNT, getShippedToolPage } from '@/pages/tools/_shipped';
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
  id: 'text.ascii_art_generator', slug: 'ascii-art-generator', category_id: 'cat_text',
  name: 'ASCII Art Generator', description_md: 'Render block ASCII art.',
  input_type: 'text', output_type: 'text', plan_gate: 'free',
  metadata: null, sort_order: 16, is_active: true,
};
FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/tools/text/ascii-art-generator']}>
        <AsciiArtGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('AsciiArtGeneratorPage — registry', () => {
  it('is registered', () => {
    expect(SHIPPED_TOOL_PAGES['text.ascii_art_generator']).toBeDefined();
    expect(getShippedToolPage('text.ascii_art_generator')).toBeDefined();
  });
  it('advances the shipped count floor', () => {
    expect(SHIPPED_TOOL_COUNT).toBeGreaterThanOrEqual(57);
  });
  it('resolves via fallback-manifest', () => {
    expect(findShippedToolFallback('text', 'ascii-art-generator')).not.toBeNull();
  });
});

describe('AsciiArtGeneratorPage — render', () => {
  it('renders the header', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: /ASCII Art Generator/i, level: 1 })).toBeInTheDocument();
  });
  it('shows the output placeholder pre-first-run', async () => {
    renderPage();
    expect(await screen.findByTestId('ascii-art-generator-output-placeholder')).toBeInTheDocument();
  });
});

describe('AsciiArtGeneratorPage — happy path', () => {
  it('renders multi-line block art for "HI"', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByTestId<HTMLTextAreaElement>('ascii-art-generator-text'), 'HI');
    await user.click(screen.getByTestId('ascii-art-generator-run'));
    const out = await screen.findByTestId('ascii-art-generator-output');
    const text = out.textContent ?? '';
    // 5-row output: the rendered text should have ≥4 newlines internally.
    expect(text.split('\n').length).toBeGreaterThanOrEqual(5);
    // Block font uses '#' as the foreground pixel — assert it shows up.
    expect(text).toContain('#');
  });
});

describe('AsciiArtGeneratorPage — runner contracts', () => {
  it('default font=block, spacing=1: "A" produces 5 rows, width=5', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.ascii_art_generator',
      inputs: { text: 'A' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.height).toBe(5);
    expect(result.outputs.width).toBe(5); // 1 glyph × 5 width, no separator
    expect(result.outputs.font).toBe('block');
    expect((result.outputs.text as string).split('\n')).toHaveLength(5);
  });

  it('uppercases lowercase input (block font has only uppercase glyphs)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const r1 = await runner!.run({ toolId: 'text.ascii_art_generator', inputs: { text: 'a' } });
    const r2 = await runner!.run({ toolId: 'text.ascii_art_generator', inputs: { text: 'A' } });
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) throw new Error('expected ok=true');
    expect(r1.outputs.text).toBe(r2.outputs.text);
  });

  it('character_spacing=3 widens output: 2 chars → 5+3+5 = 13 wide', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.ascii_art_generator',
      inputs: { text: 'AB', character_spacing: 3 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    expect(result.outputs.width).toBe(13);
    // Every row should be exactly 13 chars wide.
    for (const row of (result.outputs.text as string).split('\n')) {
      expect(row).toHaveLength(13);
    }
  });

  it('character_spacing clamps to [0, 5]', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const tight = await runner!.run({
      toolId: 'text.ascii_art_generator',
      inputs: { text: 'AB', character_spacing: -10 },
    });
    expect(tight.ok).toBe(true);
    if (!tight.ok) throw new Error('expected ok=true');
    expect(tight.outputs.width).toBe(10); // 2 × 5, clamped to spacing=0

    const wide = await runner!.run({
      toolId: 'text.ascii_art_generator',
      inputs: { text: 'AB', character_spacing: 999 },
    });
    expect(wide.ok).toBe(true);
    if (!wide.ok) throw new Error('expected ok=true');
    expect(wide.outputs.width).toBe(15); // 2 × 5 + 1 × 5 (clamped to spacing=5)
  });

  it('unmapped chars render as blank glyphs (spacing preserved)', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    const result = await runner!.run({
      toolId: 'text.ascii_art_generator',
      inputs: { text: 'A%B' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected ok=true');
    // 3 glyphs, default spacing=1 → 5+1+5+1+5 = 17 wide.
    expect(result.outputs.width).toBe(17);
  });

  it('missing text → VALIDATION_FAILED', async () => {
    const { getRunner } = await import('@/lib/runners');
    const runner = getRunner('text-runner');
    // @ts-expect-error — exercise requireString
    const result = await runner!.run({ toolId: 'text.ascii_art_generator', inputs: {} });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('expected ok=false');
    expect(result.errorCode).toBe('VALIDATION_FAILED');
  });
});

describe('AsciiArtGeneratorPage — locale parity', () => {
  it('exposes leaf keys', () => {
    const block = (toolsEn as Record<string, unknown>).ascii_art_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of ['title', 'description', 'text_label', 'text_help', 'spacing_label', 'spacing_help', 'dimensions_chip']) {
      expect(block).toHaveProperty(k);
    }
  });
});
