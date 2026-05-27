// <Trans> wrapper utility (T-207 / PRD-17 §5.7, §17).
//
// Thin re-export of react-i18next's <Trans> component with a narrowed,
// disciplined prop surface that enforces the Nexvert i18n conventions:
//
//   - `i18nKey` is REQUIRED and must be a stable string identifier
//     (never derived from display text — PRD-17 §5.5).
//   - Inline elements are passed via the `components` array using the
//     numeric placeholder convention `<0>…</0>`, `<1>…</1>`, etc.
//     (PRD-17 §17 — "raw HTML in JSON is forbidden").
//   - Named interpolation values flow through `values`; positional
//     placeholders are not permitted (PRD-17 §5.7).
//   - ICU MessageFormat (plural / select) is resolved by the
//     i18next-icu plugin already wired in `./index.ts`. Pass `count` for
//     pluralization; for select rules pass any named `values` key the
//     ICU pattern references (e.g. `{ role: 'staff' }`).
//
// Why a wrapper and not the raw react-i18next <Trans>?
//   1. We want one canonical import path so a future migration
//      (e.g. switching the ICU plugin or adding a default-namespace
//      override) touches one file per repo, not every call site.
//   2. The wrapper documents the conventions inline — every contributor
//      who Cmd-clicks the import lands on this file.
//   3. The narrowed type surface forbids legacy patterns (passing the
//      key as a child, omitting `i18nKey`, etc.) that the upstream
//      <Trans> permits but our lint guardrails (T-209) reject.
//
// Keep this file byte-identical to `nexvert-admin/src/i18n/Trans.tsx`
// (cross-repo CI diff in T-209 lint:i18n will enforce).
//
// Scope owned by T-207:
//   - Trans wrapper component (this file).
//   - usePlural + useSelect helper hooks (see `./usePlural.ts`).
//
// NOT owned by T-207:
//   - The translation JSON files under public/locales/<lng>/<ns>.json — T-201.
//   - Existing chrome conversion to t() — T-204.
//   - Spanish + Hindi content — T-205.
//   - Codegen key types — T-206.
//   - lint-i18n CI script — T-209.

import { Trans as ReactI18nextTrans } from 'react-i18next';
import type { ReactElement, ReactNode } from 'react';

export interface TransProps {
  /**
   * Stable English-like key identifier. Keys are never derived from
   * display text — renaming a button caption never changes the key.
   * Format: `<namespace>.<dotted.path>` (PRD-17 §5.5).
   */
  i18nKey: string;

  /**
   * Optional namespace override. If omitted, the wrapper uses the
   * default namespace (`common`) or the namespace prefix encoded in
   * `i18nKey` (e.g. `'auth.signin.title'` → `auth` namespace).
   *
   * Pass an explicit value when a component needs to resolve keys
   * outside its surrounding `<I18nextProvider>` default — e.g. an
   * error-boundary inside a tool-runner reaching into the `errors`
   * namespace.
   */
  ns?: string;

  /**
   * Named interpolation values. Positional placeholders (`{0}`) are
   * forbidden by lint; use names like `{ count, name, role }`
   * matching the placeholders inside the translation value.
   * (PRD-17 §5.7).
   */
  values?: Record<string, unknown>;

  /**
   * ICU MessageFormat count for pluralization. Pass alongside (or
   * inside) `values`; the ICU plugin maps it to the `=0 / one / other`
   * arms in the translation pattern (PRD-17 §5.6).
   */
  count?: number;

  /**
   * Inline React elements referenced by numeric placeholders in the
   * translation value. Example:
   *
   *   value: "Read the {0} or contact {1}."
   *   components: [<a href="/docs">docs</a>, <a href="/support">support</a>]
   *
   * Translation files must use ONLY numeric `<0>…</0>` placeholders;
   * raw HTML (`<a>`, `<strong>`, etc.) is forbidden in JSON (PRD-17 §14).
   *
   * Typed as `readonly ReactElement[]` to match react-i18next's
   * upstream expectation. Pass an empty element (`<a href="…" />`)
   * and let the translation value supply the inner text.
   */
  components?: readonly ReactElement[];

  /**
   * Optional default-value fallback rendered when the key is missing
   * in BOTH the requested locale and `en-US`. The i18n config returns
   * `''` in production and the key path itself in dev (PRD-17 §5.8);
   * setting this overrides the default for one call site.
   *
   * Use sparingly — preferring complete `en-US` coverage is the
   * canonical contract.
   */
  defaults?: string;
}

/**
 * Render a translation with inline React elements.
 *
 * For purely text translations with simple interpolation, prefer the
 * `useTranslation().t(key, values)` call — `<Trans>` is reserved for
 * cases where the translated value embeds inline elements.
 *
 * Examples:
 *
 *   // Text + interpolated count + an inline link
 *   <Trans
 *     i18nKey="favorites.empty_state.cta"
 *     values={{ count: 0 }}
 *     components={[<a href="/tools" key="tools" />]}
 *   />
 *
 *   // Pluralized with ICU
 *   <Trans i18nKey="comments.count" count={replies.length} />
 *
 *   // Select with ICU
 *   <Trans
 *     i18nKey="comments.byline.author"
 *     values={{ role: author.role, name: author.name }}
 *   />
 */
export function Trans(props: TransProps): ReactNode {
  const { i18nKey, ns, values, count, components, defaults } = props;
  return (
    <ReactI18nextTrans
      i18nKey={i18nKey}
      ns={ns}
      values={values}
      count={count}
      components={components}
      defaults={defaults}
    />
  );
}
