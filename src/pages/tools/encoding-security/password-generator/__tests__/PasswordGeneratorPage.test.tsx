// Smoke tests for the Password Generator page (TOOL-encoding_security.password_generator).
//
// What this pins (per task acceptance — phase-5-tool-builds-p0)
// ─────────────────────────────────────────────────────────────────────────
//   1. Shipped-registry sanity — `encoding_security.password_generator`
//      tool_id has a mapped lazy page so the dispatcher resolves it.
//      Coexists with the prior 24 shipped tools; assert >= 24 for
//      forward-compat with concurrent ships.
//   2. Header renders the tool name (via `ToolPageShell` reading
//      `tool.name`).
//   3. Default-render auto-generate: on mount the page kicks off a run
//      with the inventory defaults (length 16, uppercase+numbers+symbols
//      on). The output `<pre>` shows a 16-char password and the entropy
//      chip + duration chip appear.
//   4. Length clamping: typing 9999 visually clamps to 256; typing '' or
//      below 4 clamps to 4. Pins the runner's [4, 256] cap so the runner
//      never receives an illegal value from this UI.
//   5. Charset toggle wiring: turning off uppercase + numbers + symbols
//      surfaces a "lowercase-only" hint AND still allows Generate (UI is
//      not allowed to override the runner's source-of-truth — lowercase
//      alone is legal). Subsequent generate produces a lowercase-only
//      password (regex check `[a-z]+`).
//   6. Entropy chip math: with default 16 chars + uppercase+numbers+
//      symbols on, alphabet size = 26+26+10+25 = 87, entropy ≈
//      16 * log2(87) ≈ 103 bits. Test asserts the chip text contains
//      "103 bits" (rounded).
//   7. Locale parity: `tools.password_generator` exposes every key the
//      page reads via `t(...)`.

import { describe, it, expect, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import i18next, { type i18n as I18nInstance } from 'i18next';
import ICU from 'i18next-icu';

import PasswordGeneratorPage from '@/pages/tools/encoding-security/password-generator/PasswordGeneratorPage';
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
  id: 'encoding_security.password_generator',
  slug: 'password-generator',
  category_id: 'cat_encoding_security',
  name: 'Password Generator',
  description_md: 'Generate a cryptographically secure random password.',
  input_type: 'form',
  output_type: 'text',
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
      <MemoryRouter
        initialEntries={['/tools/encoding-security/password-generator']}
      >
        <PasswordGeneratorPage category={FIXTURE_CATEGORY} tool={FIXTURE_TOOL} />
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

describe('PasswordGeneratorPage — registry', () => {
  it('is registered as a shipped tool page', () => {
    expect(
      SHIPPED_TOOL_PAGES['encoding_security.password_generator'],
    ).toBeDefined();
    expect(
      getShippedToolPage('encoding_security.password_generator'),
    ).toBeDefined();
    expect(getShippedToolPage('encoding_security.does_not_exist')).toBeUndefined();
  });

  it('coexists with prior shipped tools (>= 25)', () => {
    expect(SHIPPED_TOOL_PAGES['text.case_converter']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.uuid_v4_generator']).toBeDefined();
    expect(SHIPPED_TOOL_PAGES['encoding_security.sha512_hash']).toBeDefined();
    expect(Object.keys(SHIPPED_TOOL_PAGES).length).toBeGreaterThanOrEqual(25);
  });
});

describe('PasswordGeneratorPage — happy path', () => {
  it('renders the tool name in the header', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', {
        name: /Password Generator/i,
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it('auto-generates a 16-character password on mount with default options', async () => {
    renderPage();

    // The page auto-runs on mount with inventory defaults.
    await waitFor(
      () => {
        expect(screen.getByTestId('password-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const out = screen.getByTestId('password-output').textContent ?? '';
    expect(out.length).toBe(16);
    // Each char drawn from lower+upper+digits+symbols.
    expect(out).toMatch(/^[A-Za-z0-9!@#$%^&*()\-_=+\[\]{};:,.<>?]{16}$/);

    expect(screen.getByTestId('password-entropy-chip')).toBeInTheDocument();
    expect(screen.getByTestId('password-duration')).toBeInTheDocument();
  });

  it('shows entropy chip ≈ 103 bits for 16 chars × full charset', async () => {
    renderPage();

    await waitFor(
      () => {
        expect(screen.getByTestId('password-entropy-chip')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // 16 * log2(26+26+10+25) = 16 * log2(87) ≈ 103.0 bits.
    const chip = screen.getByTestId('password-entropy-chip').textContent ?? '';
    expect(chip).toMatch(/103\s*bits/);
  });

  it('re-generates on Generate click with a different password', async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(
      () => {
        expect(screen.getByTestId('password-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );
    const first = screen.getByTestId('password-output').textContent ?? '';

    await user.click(screen.getByTestId('password-run'));

    await waitFor(
      () => {
        const cur = screen.getByTestId('password-output').textContent ?? '';
        expect(cur).not.toBe(first);
      },
      { timeout: 2000 },
    );
  });
});

describe('PasswordGeneratorPage — length clamping', () => {
  it('clamps length input visually at the runner cap (256)', async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getByTestId('password-length')).toBeInTheDocument(),
    );

    const input = screen.getByTestId('password-length') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '9999' } });
    expect(input.value).toBe('256');
  });

  it('coerces below-minimum and empty input back to the minimum (4)', async () => {
    renderPage();

    await waitFor(() =>
      expect(screen.getByTestId('password-length')).toBeInTheDocument(),
    );

    const input = screen.getByTestId('password-length') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '2' } });
    expect(input.value).toBe('4');
    fireEvent.change(input, { target: { value: '20' } });
    expect(input.value).toBe('20');
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('4');
  });
});

describe('PasswordGeneratorPage — charset toggles', () => {
  it('surfaces a lowercase-only hint when all 3 toggles are off and still generates', async () => {
    const user = userEvent.setup();
    renderPage();

    // Wait for initial auto-run so the output card is visible (toggles
    // live in the input card and are visible from the start, but we want
    // to assert against the post-toggle re-generation).
    await waitFor(
      () => {
        expect(screen.getByTestId('password-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    // Flip all 3 optional toggles OFF.
    await user.click(screen.getByTestId('password-toggle-uppercase'));
    await user.click(screen.getByTestId('password-toggle-numbers'));
    await user.click(screen.getByTestId('password-toggle-symbols'));

    expect(
      screen.getByTestId('password-lowercase-only-hint'),
    ).toBeInTheDocument();

    // Generate again — lowercase alone is still legal at the runner.
    await user.click(screen.getByTestId('password-run'));

    await waitFor(
      () => {
        const cur = screen.getByTestId('password-output').textContent ?? '';
        expect(cur).toMatch(/^[a-z]{16}$/);
      },
      { timeout: 2000 },
    );
  });
});

describe('PasswordGeneratorPage — output controls', () => {
  it('toggles reveal/mask via the Show/Hide button', async () => {
    const user = userEvent.setup();
    renderPage();

    await waitFor(
      () => {
        expect(screen.getByTestId('password-output')).toBeInTheDocument();
      },
      { timeout: 2000 },
    );

    const reveal = screen.getByTestId('password-reveal');
    const before = screen.getByTestId('password-output').textContent ?? '';
    expect(before).not.toMatch(/^•+$/);

    await user.click(reveal);
    const masked = screen.getByTestId('password-output').textContent ?? '';
    expect(masked).toMatch(/^•+$/);
    expect(masked.length).toBe(16);

    await user.click(reveal);
    const reshown = screen.getByTestId('password-output').textContent ?? '';
    expect(reshown).not.toMatch(/^•+$/);
  });
});

describe('PasswordGeneratorPage — locale parity', () => {
  it('exposes the keys the page reads from the tools.password_generator block', () => {
    const block = (toolsEn as Record<string, unknown>)
      .password_generator as Record<string, unknown>;
    expect(block).toBeDefined();
    for (const k of [
      'title',
      'description',
      'length_label',
      'length_help',
      'charset_label',
      'toggle_uppercase',
      'toggle_numbers',
      'toggle_symbols',
      'lowercase_note',
      'lowercase_only_hint',
      'run_cta',
      'show_cta',
      'hide_cta',
      'entropy_chip',
    ]) {
      expect(block).toHaveProperty(k);
    }
  });
});
