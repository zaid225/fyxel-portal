// ICU helper hooks (T-207 / PRD-17 §5.6).
//
// `usePlural` and `useSelect` are thin, typed wrappers around
// `useTranslation().t()` that document and enforce the two ICU
// MessageFormat patterns we use across the app:
//
//   - **plural** — count-driven `=0 / one / other` arms.
//   - **select** — discriminated-union arms keyed by a named value
//     (e.g. `role`, `kind`, `outcome`).
//
// Both hooks return a callable that resolves the key against the
// active i18n instance. They exist mainly to:
//
//   1. Centralize the "always pass `count` as a named value" rule
//      (PRD-17 §5.6) so call sites never accidentally interpolate it
//      as a string fragment.
//   2. Make the call site read as "this is a plural" / "this is a
//      select", which the lint-i18n script (T-209) can scan for.
//   3. Provide a single import path so a future runtime change
//      (e.g. swapping i18next-icu for a custom formatter) does not
//      ripple across the entire codebase.
//
// For non-ICU translations (plain text or simple `{name}`
// interpolation), call `useTranslation().t()` directly — the hooks
// here add no value and the indirection only obscures the call site.
//
// Keep this file byte-identical to
// `nexvert-admin/src/i18n/usePlural.ts` (cross-repo CI diff in T-209
// lint:i18n will enforce).
//
// Scope owned by T-207:
//   - usePlural + useSelect (this file).
//   - Trans wrapper (see `./Trans.tsx`).
//
// NOT owned by T-207:
//   - Date/time formatting — use `Intl.DateTimeFormat` directly per
//     PRD-17 §5.6 (intentionally not wrapped here; it is a stdlib API).
//   - Number formatting — use `Intl.NumberFormat` directly for the
//     same reason.
//   - Codegen for key-literal types — T-206.

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Resolve a translation key whose value uses ICU plural rules.
 *
 * Example translation value:
 *
 *   "favorites.count": "{count, plural, =0{No favorites yet} one{# favorite} other{# favorites}}"
 *
 * Call site:
 *
 *   const plural = usePlural();
 *   const label = plural('favorites.count', favorites.length);
 *
 * The hook always passes `count` as a named interpolation value so
 * the ICU plugin can resolve the plural arm. Additional named values
 * may be supplied via the third argument and are merged into the
 * interpolation map.
 *
 * Returned function is memoized on the `t` reference; safe to spread
 * into dependency arrays.
 */
export function usePlural(namespace?: string): (
  key: string,
  count: number,
  values?: Record<string, unknown>,
) => string {
  const { t } = useTranslation(namespace);
  return useCallback(
    (key: string, count: number, values?: Record<string, unknown>) => {
      const result = t(key, { count, ...(values ?? {}) });
      return typeof result === 'string' ? result : String(result);
    },
    [t],
  );
}

/**
 * Resolve a translation key whose value uses ICU select rules.
 *
 * Example translation value:
 *
 *   "comments.byline.author": "{role, select, staff{Nexvert staff} admin{Admin} other{User}}: {name}"
 *
 * Call site:
 *
 *   const select = useSelect();
 *   const byline = select('comments.byline.author', { role: author.role, name: author.name });
 *
 * The discriminator key (here `role`) and its value must appear in
 * the `values` map. The `other` arm of the ICU select acts as the
 * fallback when the discriminator does not match any named arm — see
 * PRD-17 §5.6.
 *
 * Returned function is memoized on the `t` reference; safe to spread
 * into dependency arrays.
 */
export function useSelect(namespace?: string): (
  key: string,
  values: Record<string, unknown>,
) => string {
  const { t } = useTranslation(namespace);
  return useCallback(
    (key: string, values: Record<string, unknown>) => {
      const result = t(key, values);
      return typeof result === 'string' ? result : String(result);
    },
    [t],
  );
}
