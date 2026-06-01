// Smoke tests for the UUID v4 Generator page (TOOL-encoding_security.uuid_v4_generator).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity: the
//      `encoding_security.uuid_v4_generator` tool_id has a mapped lazy
//      page so the dispatcher in `pages/tools/[category]/[slug]/index.tsx`
//      resolves it. Coexists with the prior 19 shipped tools. Assert >=
//      19 to stay forward-compatible with concurrent ships.
//   2. Header renders the tool name (via `ToolPageShell` reading
//      `tool.name`).
//   3. Happy path (count = 1): click Generate → output `<pre>` shows
//      exactly one RFC 4122 v4 UUID; count chip says "1 UUIDs"; duration
//      chip is present.
//   4. Bulk happy path (count = 5): click Generate → output shows 5 newline-
//      separated v4 UUIDs; count chip says "5 UUIDs". Pins the count > 1
//      branch (runner returns `uuids` only, no singular `uuid` field) at
//      the page surface.
//   5. UI count clamping: typing 9999 into the count input clamps to 1000
//      visually BEFORE the run dispatch, so the runner only ever sees
//      legal values from this UI. (The runner clamps too — but the UI
//      clamp is what the user sees, and it must match the runner cap.)
//   6. Empty-input is structurally impossible (count defaults to 1 and
//      typing '' resets to 1), so the page's placeholder is only visible
//      pre-first-run. Test asserts the placeholder is visible before the
//      first Generate click.
//   7. Locale parity: `tools.uuid_v4_generator` exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import UuidV4GeneratorPage from '@/pages/tools/encoding-security/uuid-v4-generator/UuidV4GeneratorPage';
import {
  SHIPPED_TOOL_PAGES,
  getShippedToolPage,
} from '@/pages/tools/_shipped';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsEn from '../../../../../../public/locales/en-US/tools.json';

// ─────────────────────────────────────────────────────────────────────────
// Test harness.
// ─────────────────────────────────────────────────────────────────────────

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  id: 'cat_encoding_security',
  slug: 'encoding-security',
  name: 'Encoding & Security Tools',
  icon: 'Lock',
  description: 'Encode, decode, hash, sign, verify.',
  sort_order: 30,
  is_active: true,
  metadata: null,
  tools: [],
};

const FIXTURE_TOOL: PublicTool = {
  id: 'encoding_security.uuid_v4_generator',
  slug: 'uuid-v4-generator',
  category_id: 'cat_encoding_security',
  name: 'UUID v4 Generator',
  description_md: 'Generate UUID v4 (bulk mode).',
  input_type: 'form',
  output_type: 'text',
  plan_gate: 'free',
  metadata: null,
  sort_order: 60,
  is_active: true,
};

FIXTURE_CATEGORY.tools = [FIXTURE_TOOL];

function renderPage() {
  const i18n = makeI18n();
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter
        initialEntries={['/tools/encoding-security/uuid-v4-generator']}
      >
        <UuidV4GeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

// ─────────────────────────────────────────────────────────────────────────
// Tests.
// ─────────────────────────────────────────────────────────────────────────

describe('UuidV4GeneratorPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(
      SHIPPED_TOOL_PAGES['encoding_security.uuid_v4_generator'],
    ).toBeDefined();
    expect(
      getShippedToolPage('encoding_security.uuid_v4_generator'),
    ).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.url_encode']).toBeDefined();
    expect(
      SHIPPED_TOOL_PAGES['encoding_security.html_entities_decode'],
    ).toBeDefined();
    // 7 text + 5 json_data + 7 encoding_security (incl. this ship) = 19+.
    // Assert >= 19 to stay forward-compatible with concurrent ships.
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(19);
  });
});

describe('UuidV4GeneratorPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /UUID v4 Generator/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('generates one v4 UUID by default and renders count + duration chips', async () => {
    const user = userEvent.setup();
    renderPage();

    // Default count = 1; just click Generate.
    await user.click(screen.getByTestId('uuid-v4-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('uuid-v4-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const output = screen.getByTestId('uuid-v4-output').textContent ?? '';
    expect(output.trim()).toMatch(UUID_V4_RE);
    // Singleton: no newline between IDs.
    expect(output.split('\n').filter(Boolean)).toHaveLength(1);

    expect(screen.getByTestId('uuid-v4-duration')).toBeInTheDocument();
    const chip = screen.getByTestId('uuid-v4-count-chip').textContent ?? '';
    expect(chip).toContain('1 UUIDs');
  });
});

describe('UuidV4GeneratorPage — bulk path', () => {
  it('generates N distinct v4 UUIDs when count > 1', async () => {
    const user = userEvent.setup();
    renderPage();

    // Bump count to 5 via the number input.
    const countInput = screen.getByTestId('uuid-v4-count') as HTMLInputElement;
    fireEvent.change(countInput, { target: { value: '5' } });
    expect(countInput.value).toBe('5');

    await user.click(screen.getByTestId('uuid-v4-run'));

    await waitFor(
      () => {
        expect(screen.getByTestId('uuid-v4-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const lines = (screen.getByTestId('uuid-v4-output').textContent ?? '')
      .split('\n')
      .filter(Boolean);
    expect(lines).toHaveLength(5);
    for (const u of lines) expect(u).toMatch(UUID_V4_RE);
    // Probabilistic — 5 v4 UUIDs colliding has negligible probability.
    expect(new Set(lines).size).toBe(5);

    const chip = screen.getByTestId('uuid-v4-count-chip').textContent ?? '';
    expect(chip).toContain('5 UUIDs');
  });
});

describe('UuidV4GeneratorPage — count clamping', () => {
  it('clamps the count input visually at the runner cap (1000)', () => {
    renderPage();

    const countInput = screen.getByTestId('uuid-v4-count') as HTMLInputElement;
    fireEvent.change(countInput, { target: { value: '9999' } });

    // UI clamp pins the runner cap so the runner never receives an
    // illegal value through this surface.
    expect(countInput.value).toBe('1000');
  });

  it('coerces empty input back to the minimum (1)', () => {
    renderPage();

    const countInput = screen.getByTestId('uuid-v4-count') as HTMLInputElement;
    fireEvent.change(countInput, { target: { value: '7' } });
    expect(countInput.value).toBe('7');
    fireEvent.change(countInput, { target: { value: '' } });
    expect(countInput.value).toBe('1');
  });
});

describe('UuidV4GeneratorPage — pre-first-run placeholder', () => {
  it('shows the output placeholder before the first Generate click', () => {
    renderPage();
    expect(
      screen.getByTestId('uuid-v4-output-placeholder'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('uuid-v4-output')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('uuid-v4-count-chip'),
    ).not.toBeInTheDocument();
  });
});

describe('UuidV4GeneratorPage — locale parity', () => {
  it('exposes the keys the page reads from the tools.uuid_v4_generator block', () => {
    const block = (toolsEn as Record<string, unknown>)
      .uuid_v4_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'count_label',
      'count_help',
      'run_cta',
      'count_chip',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
