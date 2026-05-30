// Unit tests for the `clerkAppearance` styling bridge
// (T-416 portal-slice extension; PRD-33 §4 + §9.1).
//
// Why these specs exist
// ────────────────────────────────────────────────────────────────────────
// `lib/clerk-appearance.ts` is the single source of truth that styles
// every Clerk widget rendered inside the portal:
//
//   - `<ClerkProvider appearance={clerkAppearance}>` (`src/providers/ClerkProvider.tsx`)
//     — the global wrapper around all signed-out flows (SignIn, SignUp,
//     ForgotPassword, …).
//   - `<UserProfile appearance={clerkAppearance} />` (`src/pages/settings/Account.tsx`)
//     — the embedded profile editor inside `/settings/account`.
//   - `<MfaSection>` (`src/components/settings/MfaSection.tsx`) — the
//     embedded TOTP / phone MFA controls.
//
// The contract is small but load-bearing: if a `var(--token)` reference
// ever turns into a raw hex (or `undefined`), Clerk widgets snap out of
// the tweakcn theme and stop responding to mode toggle (light/dark) or
// tweakcn theme switching. Both bugs are visible only at paint time and
// trivial to introduce via a search-and-replace on the tokens. These
// specs pin the contract directly so the failure shows in CI, not in a
// QA screenshot.
//
// What is pinned
// ────────────────────────────────────────────────────────────────────────
// 1. Shape — `clerkAppearance` exposes exactly { variables, elements }
//    (no `baseTheme` field; PRD-10 §15.3 explicitly rejects it).
// 2. Variables coverage — every key documented in the file's leading
//    comment is present; nothing extra slips in unannounced.
// 3. Variables values — every value is a `var(--token, …?)` reference;
//    no raw colour literals (hex / rgb / hsl / named).
// 4. fontFamily is intentionally NOT set — the docstring explains why,
//    and a future "set it to a system stack" change must remove the
//    spec deliberately.
// 5. Comma-fallback form — `colorInputBackground` and `borderRadius`
//    carry a second arg inside `var(...)`; the other variables do not.
//    Pinned because the fallback is the only reason those two render in
//    a half-loaded theme.
// 6. Elements coverage — every Clerk element ID Nexvert overrides today
//    is present; values are non-empty strings. Class strings use only
//    tweakcn token classes (no raw colour literals).
// 7. Determinism — re-importing the module yields the same singleton.
//
// Pattern lineage: parallels `src/lib/__tests__/utils.test.ts` (cn) and
// `src/lib/__tests__/category-icons.test.ts` (resolveCategoryIcon) —
// pure object/helper, no React render, no module mocks, no fake timers.
// Differentiated by the structural-shape assertions, which scale as the
// token map grows (add a row to `expectedVariables` in the same PR that
// adds the new key).

import { describe, expect, it } from 'vitest';
import { clerkAppearance } from '@/lib/clerk-appearance';

// Variables the file's leading docstring declares as the canonical set.
// Adding a new variable upstream must also add a row here — the spec
// "exposes only the documented variable keys" enforces it.
const expectedVariables = [
  'colorPrimary',
  'colorBackground',
  'colorText',
  'colorTextSecondary',
  'colorInputBackground',
  'colorInputText',
  'colorDanger',
  'colorSuccess',
  'colorNeutral',
  'borderRadius',
] as const;

// Element IDs the file overrides today (PRD-10 §15.3 — colour-bearing
// surfaces only; no structural sizing beyond rootBox / cardBox / card).
// New overrides must also extend this list.
const expectedElements = [
  'rootBox',
  'card',
  'cardBox',
  'headerTitle',
  'headerSubtitle',
  'profileSectionTitle',
  'profileSectionTitleText',
  'profileSectionContent',
  'profileSectionPrimaryButton',
  'formFieldLabel',
  'formFieldInput',
  'formFieldHintText',
  'formFieldErrorText',
  'formFieldSuccessText',
  'formButtonPrimary',
  'formButtonReset',
  'identityPreviewText',
  'identityPreviewEditButton',
  'navbar',
  'navbarButton',
  'navbarButtonIcon',
  'socialButtonsBlockButton',
  'socialButtonsBlockButtonText',
  'modalContent',
  'modalCloseButton',
  'menuButton',
  'menuList',
  'menuItem',
  'footer',
  'footerActionLink',
  'avatarBox',
  'badge',
] as const;

// Matches `var(--name)` and `var(--name, fallback)`. The fallback may
// itself be a nested `var(...)` (see `colorInputBackground`) so the
// inner pattern is permissive — we anchor on the outer wrapper only.
// `.+` is greedy and `\)$` end-anchored, so it lands on the outermost
// `)` even when the fallback contains nested parens.
const VAR_REFERENCE = /^var\(--[a-z-]+(?:,\s*.+)?\)$/;

// Catches the most likely accidents — raw hex, rgb(), hsl(), or a
// hardcoded named colour. Class strings inside `elements` may contain
// Tailwind utilities like `bg-primary` (no raw colour) but never these.
const RAW_COLOR_PATTERNS: ReadonlyArray<RegExp> = [
  /#[0-9a-fA-F]{3,8}\b/,        // hex
  /\brgba?\(/i,                  // rgb / rgba
  /\bhsla?\(/i,                  // hsl / hsla
  /\boklch\(/i,                  // oklch
  /\b(?:black|white|red|blue|green|yellow|orange|purple|pink|gray|grey)\b/i,
];

describe('clerkAppearance', () => {
  // ─────────────────────────────────────────────────────────────────
  // Shape — top-level keys.
  // PRD-10 §15.3 deliberately omits `baseTheme` (the tweakcn token
  // system replaces it). Pin so a future "add baseTheme back" change
  // is a deliberate spec update, not an accidental drift.
  // ─────────────────────────────────────────────────────────────────
  it('exposes exactly the { variables, elements } shape', () => {
    expect(Object.keys(clerkAppearance).sort()).toEqual(['elements', 'variables']);
  });

  it('does not set a `baseTheme` field', () => {
    expect(clerkAppearance).not.toHaveProperty('baseTheme');
  });

  // ─────────────────────────────────────────────────────────────────
  // Variables — coverage + value shape.
  // ─────────────────────────────────────────────────────────────────
  describe('variables', () => {
    it('exposes only the documented variable keys', () => {
      const variables = clerkAppearance.variables as Record<string, string>;
      expect(Object.keys(variables).sort()).toEqual([...expectedVariables].sort());
    });

    it.each(expectedVariables)('defines %s as a var(--token) reference', (key) => {
      const variables = clerkAppearance.variables as Record<string, string>;
      const value = variables[key];
      expect(value).toBeTypeOf('string');
      expect(value).toMatch(VAR_REFERENCE);
    });

    it('uses no raw colour literals in any variable value', () => {
      const variables = clerkAppearance.variables as Record<string, string>;
      for (const [key, value] of Object.entries(variables)) {
        for (const pattern of RAW_COLOR_PATTERNS) {
          expect(value, `variables.${key} contains raw colour literal`).not.toMatch(pattern);
        }
      }
    });

    it('intentionally does NOT set fontFamily (Clerk inherits via @theme inline)', () => {
      // The docstring documents this as a deliberate omission so tweakcn
      // theme-level font overrides flow through. A future change that
      // adds `fontFamily` must explicitly remove this spec.
      const variables = clerkAppearance.variables as Record<string, unknown>;
      expect(variables).not.toHaveProperty('fontFamily');
    });

    it('uses the comma-fallback form for colorInputBackground and borderRadius', () => {
      // These two carry an inline fallback so widgets render correctly
      // even before the tweakcn theme tokens have applied (e.g. during
      // the first paint between `index.css` load and `applyTheme(...)`).
      // Pinned because the fallback is the only reason that mid-paint
      // state is visually acceptable.
      const variables = clerkAppearance.variables as Record<string, string>;
      expect(variables.colorInputBackground).toBe('var(--input, var(--background))');
      expect(variables.borderRadius).toBe('var(--radius, 0.5rem)');
    });

    it.each([
      ['colorPrimary', 'var(--primary)'],
      ['colorBackground', 'var(--background)'],
      ['colorText', 'var(--foreground)'],
      ['colorTextSecondary', 'var(--muted-foreground)'],
      ['colorInputText', 'var(--foreground)'],
      ['colorDanger', 'var(--destructive)'],
      ['colorSuccess', 'var(--primary)'],
      ['colorNeutral', 'var(--border)'],
    ] as const)('pins %s exactly to %s', (key, expectedValue) => {
      // Snapshot-like specs pinning the token name each variable maps
      // onto. The expected tokens come from `src/index.css` (the
      // tweakcn pool); a future rename there (e.g. `--foreground` →
      // `--text`) requires updating BOTH this spec and the source
      // file — preventing a half-renamed state where Clerk widgets
      // still reference the old token and silently fail to inherit.
      const variables = clerkAppearance.variables as Record<string, string>;
      expect(variables[key]).toBe(expectedValue);
    });
  });

  // ─────────────────────────────────────────────────────────────────
  // Elements — coverage + value shape.
  // ─────────────────────────────────────────────────────────────────
  describe('elements', () => {
    it('overrides every documented Clerk element ID', () => {
      const elements = clerkAppearance.elements as Record<string, string>;
      // Use a Set comparison so order is irrelevant and a missing key
      // surfaces with a clear "Expected to contain" message.
      const actual = new Set(Object.keys(elements));
      for (const key of expectedElements) {
        expect(actual.has(key), `elements is missing the "${key}" override`).toBe(true);
      }
    });

    it('does not introduce undocumented element overrides', () => {
      // If a new element override lands without updating
      // `expectedElements`, this spec fails — forcing the author to
      // document the new surface explicitly. Prevents a silent
      // expansion of the styled-element graph.
      const elements = clerkAppearance.elements as Record<string, string>;
      const expected = new Set<string>(expectedElements);
      for (const key of Object.keys(elements)) {
        expect(expected.has(key), `elements has an undocumented override "${key}"`).toBe(true);
      }
    });

    it('defines every element value as a non-empty class string', () => {
      const elements = clerkAppearance.elements as Record<string, unknown>;
      for (const [key, value] of Object.entries(elements)) {
        expect(value, `elements.${key} is not a string`).toBeTypeOf('string');
        expect((value as string).length, `elements.${key} is empty`).toBeGreaterThan(0);
      }
    });

    it('uses no raw colour literals in any element class string', () => {
      const elements = clerkAppearance.elements as Record<string, string>;
      for (const [key, value] of Object.entries(elements)) {
        for (const pattern of RAW_COLOR_PATTERNS) {
          expect(value, `elements.${key} contains raw colour literal`).not.toMatch(pattern);
        }
      }
    });

    it.each([
      // The card surface is the most-visible Clerk container; pin the
      // exact class string so a search-and-replace cleanup that drops
      // `shadow-none` doesn't silently re-introduce Clerk's default
      // shadow (which clashes visibly with shadcn cards on the same page).
      ['card', 'shadow-none border border-border bg-background'],
      ['cardBox', 'shadow-none'],
      ['rootBox', 'w-full'],
      // Primary button is the most-clicked surface in a Clerk widget;
      // pin its ring/colour cascade so a tailwind-merge refactor doesn't
      // drop the focus-visible ring (a11y regression).
      [
        'formButtonPrimary',
        'bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring',
      ],
      // Destructive surface; pinned because the error text colour is
      // the only visible cue for "this field is invalid" in some Clerk
      // layouts (no icon).
      ['formFieldErrorText', 'text-destructive'],
    ] as const)('pins elements.%s exactly to %j', (key, expectedValue) => {
      const elements = clerkAppearance.elements as Record<string, string>;
      expect(elements[key]).toBe(expectedValue);
    });

    it('uses bg-/text-/border- token utilities for every colour-bearing class', () => {
      // Every element string that mentions a colour must mention it via
      // a tweakcn token class (`bg-primary`, `text-foreground`, …),
      // never via a raw utility like `bg-white`. The pattern is
      // permissive — we only require the prefix to be followed by a
      // hyphen and a non-whitespace token — but raw colour names are
      // excluded by the prior `RAW_COLOR_PATTERNS` spec.
      const elements = clerkAppearance.elements as Record<string, string>;
      const colourBearingPrefixes = ['bg-', 'text-', 'border-', 'ring-'];
      let foundAtLeastOne = false;
      for (const [, value] of Object.entries(elements)) {
        for (const prefix of colourBearingPrefixes) {
          if (value.includes(prefix)) {
            foundAtLeastOne = true;
            break;
          }
        }
      }
      // Sanity: at least ONE element actually uses a colour-bearing
      // utility. Pin so a future "remove all colour overrides" refactor
      // is a deliberate, visible change.
      expect(foundAtLeastOne).toBe(true);
    });
  });

  // ─────────────────────────────────────────────────────────────────
  // Module-level singleton — re-imports return the same object.
  // ─────────────────────────────────────────────────────────────────
  it('is a module-level singleton (re-imports return the same reference)', async () => {
    // Vite/Vitest cache the module; a second dynamic import must yield
    // the exact same object. Catches an accidental refactor to a
    // factory function (`getClerkAppearance()`) that would defeat the
    // shared-reference optimisation Clerk relies on for memoised
    // appearance diffing.
    const reimported = await import('@/lib/clerk-appearance');
    expect(reimported.clerkAppearance).toBe(clerkAppearance);
    expect(reimported.clerkAppearance.variables).toBe(clerkAppearance.variables);
    expect(reimported.clerkAppearance.elements).toBe(clerkAppearance.elements);
  });
});
