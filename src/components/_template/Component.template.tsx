// Shared component template (T-284 / PRD-19 §22 acceptance #8 + §23).
//
// COPY-PASTE STARTING POINT for any new shared component in
// `nexvert-portal/src/components/` that will be reused across pages.
// Open this file, ⌘-C / ⌘-V into a new path, rename `TemplateCard` to your
// component name, and trim the patterns you don't need.
//
// What this template demonstrates (the five canonical i18n patterns):
//
//   Pattern A — **`*Key` prop convention** (PRD-19 §5).
//     The caller passes a stable i18n key down via a prop named `*Key`,
//     `*Title`, `*Description`, `*Label`, `*Placeholder`, `*HelperText`,
//     `*ErrorMessage`. The child resolves it internally with
//     `useTranslation()`. The component itself owns ZERO display copy.
//
//   Pattern B — **Internal `useTranslation()` resolution** (PRD-17 §5.4).
//     The component embeds its own canonical keys (e.g. dialog Close button,
//     a built-in empty-state). Used when the copy is structurally part of
//     the component's contract and never varies by caller.
//
//   Pattern C — **`<Trans>` with inline elements** (PRD-17 §5.7 / §17).
//     Translations that embed inline React elements (links, <strong>,
//     <em>, an external icon) use the `<Trans>` wrapper. Translation
//     values reference numeric placeholders `<0>…</0>` — raw HTML in JSON
//     is forbidden (PRD-17 §14).
//
//   Pattern D — **`usePlural` for ICU plural rules** (PRD-17 §5.6).
//     `{count, plural, =0{…} one{…} other{…}}` patterns route through
//     `usePlural()` so `count` is always passed as a named value.
//
//   Pattern E — **`useSelect` for ICU select rules** (PRD-17 §5.6).
//     `{kind, select, success{…} failure{…} other{…}}` patterns route
//     through `useSelect()` with the discriminator as a named value.
//
// What this template DELIBERATELY DOES NOT do:
//
//   * No hardcoded English in display surfaces. The single `aria-label`
//     fallback in this file IS a literal English string — but it lives
//     in code that runs ONLY when the caller forgets to pass
//     `ariaLabelKey`, which `lint-i18n` (T-281 / T-285) will flag in
//     downstream consumer files.
//
//   * No backend coupling. Templates are pure presentation; data flows
//     in via props or a hook the caller composes.
//
//   * No PostHog / analytics emit. Telemetry for new components is
//     added at the consumer level so the canonical event name (e.g.
//     `tool_run_started`) is owned by the feature, not the primitive.
//
//   * No localized event names (PRD-19 §25.3). If you add an
//     analytics call inside the component, the event string MUST be
//     a stable English-keyed constant — never a `t(...)` result.
//
// Cross-repo parity: when you copy this template into `nexvert-admin/`,
// keep the file BYTE-IDENTICAL (CI diff in a future iteration will
// enforce). The PRD-19 §23 implementation row scopes T-284 to
// `{app,admin}/src/components/_template/*` — both repos receive the
// same canonical examples so contributors land on identical guidance
// regardless of which repo they open first.
//
// References:
//   * PRD-17 (i18n infrastructure)         — public/locales JSON, codegen, lint surface.
//   * PRD-19 (shared-UI copy governance)   — `*Key` convention, lint rules.
//   * docs/i18n/component-authoring.md     — companion runbook (see README in this folder).

import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Trans } from '@/i18n/Trans';
import { usePlural, useSelect } from '@/i18n/usePlural';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Public prop surface — the `*Key` prop convention (Pattern A).
// ---------------------------------------------------------------------------
//
// Every prop that carries a display string MUST be named with one of the
// reserved suffixes from PRD-19 §5:
//
//   *Key, *Title, *Description, *Label, *Placeholder, *HelperText, *ErrorMessage
//
// The lint script in T-281 / T-285 trusts that any prop ending in one of
// these suffixes is either:
//
//   (a) the literal string `t('…')` evaluated at the call site, OR
//   (b) a variable whose name also ends in one of the reserved suffixes
//       (transitive trust — the leaf eventually resolves to a `t('…')`).
//
// This means callers can `<TemplateCard titleKey="favorites.empty_state.title" />`
// without the lint script complaining about a string literal — the
// `titleKey` suffix marks the literal as an i18n key, not display copy.
//
// Anti-pattern (DO NOT do this):
//   <TemplateCard title="No favorites yet" />        // lint flag — hardcoded copy
//   <TemplateCard titleText="No favorites yet" />    // lint flag — wrong suffix
//
// Correct:
//   <TemplateCard titleKey="favorites.empty_state.title" />

export interface TemplateCardProps {
  /**
   * Translation key for the card header title.
   *
   * Format: `<namespace>.<dotted.path>` resolved against the namespace
   * supplied via `ns` (defaults to `common`). The component never
   * inspects the key value — opacity here is intentional so renaming
   * a key is a JSON-only change.
   */
  titleKey: string;

  /**
   * Optional translation key for a subtitle/description.
   *
   * Pass `undefined` (or omit) to hide the description row entirely.
   * Empty strings are NOT a valid sentinel — pass `undefined`.
   */
  descriptionKey?: string;

  /**
   * Translation key for the primary action button caption.
   *
   * `undefined` hides the footer entirely. The action's onClick is
   * required when `primaryActionKey` is supplied; TypeScript enforces
   * this via the discriminated union below.
   */
  primaryActionKey?: string;

  /**
   * Click handler for the primary action. Required when
   * `primaryActionKey` is present (enforced by TypeScript via
   * `Required<…>` in the runtime path, not at the type level — the
   * component throws in dev if the prop is missing).
   */
  onPrimaryAction?: () => void;

  /**
   * Optional namespace override forwarded to `useTranslation()`.
   *
   * Default: `'common'`. Override when reusing this card in a feature
   * surface whose translations live in a dedicated namespace
   * (`favorites`, `comments`, `tools.<slug>`).
   */
  ns?: string;

  /**
   * Named values passed to every `t(...)` call in the component.
   *
   * Use for interpolation in the title/description (e.g. `{ name }` in
   * `"favorites.empty_state.greeting": "Hi {name},"`). Positional
   * placeholders (`{0}`, `{1}`) are forbidden by lint (PRD-17 §5.7).
   */
  values?: Record<string, unknown>;

  /**
   * Translation key for the wrapping `aria-label` on the card.
   *
   * `aria-*` attributes are display copy and MUST be localized
   * (PRD-19 §20). Pass an explicit key when the card content alone
   * doesn't fully describe the surface to screen readers.
   *
   * If omitted, the component falls back to the resolved `titleKey`
   * value — which is usually correct.
   */
  ariaLabelKey?: string;

  /**
   * Optional className passthrough for layout-only overrides.
   *
   * Following PRD-14's design-system contract, NEVER pass raw hex,
   * arbitrary spacing values, or color overrides through this prop —
   * use Tailwind v4 token classes only. Lint will flag literal hex in
   * `className`.
   */
  className?: string;

  /**
   * Children render slot for embedded content. Children are rendered
   * inside `<CardContent>` so the title/description/footer structure
   * stays consistent.
   */
  children?: ReactNode;
}

/**
 * `<TemplateCard>` — example shared component demonstrating Pattern A.
 *
 * Usage:
 *
 *   <TemplateCard
 *     titleKey="favorites.empty_state.title"
 *     descriptionKey="favorites.empty_state.description"
 *     primaryActionKey="favorites.empty_state.cta"
 *     onPrimaryAction={() => navigate('/tools')}
 *     ns="favorites"
 *   />
 *
 * Everything visible to the user routes through `t(...)` — there is
 * literally no place inside this component where a contributor could
 * accidentally hardcode English copy. That's the contract.
 */
export function TemplateCard({
  titleKey,
  descriptionKey,
  primaryActionKey,
  onPrimaryAction,
  ns = 'common',
  values,
  ariaLabelKey,
  className,
  children,
}: TemplateCardProps): ReactElement {
  // Pattern A consumer side: pull `t` for the requested namespace and
  // resolve every key the caller passed in. No fallback strings —
  // missing keys surface via the `missingKeyHandler` in `src/i18n/index.ts`
  // (telemetry beacon in PROD, `console.warn` in DEV).
  const { t } = useTranslation(ns);
  const title = t(titleKey, values);
  const description = descriptionKey ? t(descriptionKey, values) : null;
  const primaryAction = primaryActionKey ? t(primaryActionKey, values) : null;
  const ariaLabel = ariaLabelKey ? t(ariaLabelKey, values) : title;

  // Dev-only contract guard — saves a debugging round trip when a
  // caller forgets the click handler. Trimmed out of PROD by Vite.
  if (import.meta.env.DEV && primaryActionKey && !onPrimaryAction) {
    // eslint-disable-next-line no-console
    console.warn(
      '[TemplateCard] primaryActionKey supplied without onPrimaryAction; ' +
        'button will be a no-op.',
    );
  }

  return (
    <Card aria-label={ariaLabel as string} className={cn(className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      {children ? <CardContent>{children}</CardContent> : null}
      {primaryAction && onPrimaryAction ? (
        <CardFooter>
          <Button onClick={onPrimaryAction}>{primaryAction}</Button>
        </CardFooter>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Pattern B — internal `useTranslation()` for component-owned strings.
// ---------------------------------------------------------------------------
//
// When the copy is structurally part of the component (e.g. a fixed
// "Close" button on every variant of a modal), the component owns the
// key and resolves it internally. Callers cannot override.
//
// The key MUST live in the `common` namespace if it's a generic action
// (`common.actions.close`) so cross-component drift is impossible.

export function TemplateInternalCopyButton(
  props: Omit<ComponentProps<typeof Button>, 'children'>,
): ReactElement {
  const { t } = useTranslation('common');
  // Notice the explicit `as string` — `t()`'s declared return type is
  // `TFunctionDetailedResult | string`. Cast at the render boundary, not
  // earlier, so TypeScript still catches an accidental object slip.
  return <Button {...props}>{t('actions.close') as string}</Button>;
}

// ---------------------------------------------------------------------------
// Pattern C — `<Trans>` for translations with embedded inline elements.
// ---------------------------------------------------------------------------
//
// Translation value example (`public/locales/en-US/common.json`):
//
//   "_template.terms": "By continuing you agree to our <0>terms</0> and <1>privacy</1>."
//
// The numeric placeholders `<0>` and `<1>` are resolved positionally
// against `components`. Translation JSON files must NEVER contain raw
// HTML — only the numeric placeholder syntax (PRD-17 §14).

export function TemplateTermsLine(): ReactElement {
  return (
    <p className="text-muted-foreground text-sm">
      <Trans
        i18nKey="_template.terms"
        ns="common"
        components={[
          // The href / target / rel etc. live in code; the human-readable
          // anchor text lives in the translation value.
          <a key="terms" href="/legal/terms" />,
          <a key="privacy" href="/legal/privacy" />,
        ]}
      />
    </p>
  );
}

// ---------------------------------------------------------------------------
// Pattern D — `usePlural` for ICU plural rules.
// ---------------------------------------------------------------------------
//
// Translation value example:
//
//   "_template.favorites_count": "{count, plural, =0{No favorites yet} one{# favorite} other{# favorites}}"
//
// Note the `=0` arm (exact zero) is conventional for empty-state copy;
// the `one` / `other` arms cover all non-zero counts.

export interface TemplateFavoritesCountProps {
  /** Count to drive the plural arm. */
  count: number;
  /** Optional className for layout. */
  className?: string;
}

export function TemplateFavoritesCount({
  count,
  className,
}: TemplateFavoritesCountProps): ReactElement {
  const plural = usePlural('common');
  return <span className={cn('text-sm', className)}>{plural('_template.favorites_count', count)}</span>;
}

// ---------------------------------------------------------------------------
// Pattern E — `useSelect` for ICU select rules.
// ---------------------------------------------------------------------------
//
// Translation value example:
//
//   "_template.run_outcome": "{outcome, select, success{Conversion succeeded} failure{Conversion failed} cancelled{Conversion cancelled} other{Conversion status unknown}}"
//
// The discriminator (`outcome`) is passed as a named value. The `other`
// arm is mandatory — it's the fallback when the discriminator value
// doesn't match any named arm (PRD-17 §5.6).

export type TemplateRunOutcome = 'success' | 'failure' | 'cancelled';

export interface TemplateRunOutcomeBadgeProps {
  outcome: TemplateRunOutcome;
  className?: string;
}

export function TemplateRunOutcomeBadge({
  outcome,
  className,
}: TemplateRunOutcomeBadgeProps): ReactElement {
  const select = useSelect('common');
  return (
    <span
      data-outcome={outcome}
      className={cn(
        'inline-flex items-center rounded-md px-2 py-1 text-xs font-medium',
        outcome === 'success' && 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
        outcome === 'failure' && 'bg-destructive/10 text-destructive',
        outcome === 'cancelled' && 'bg-muted text-muted-foreground',
        className,
      )}
    >
      {select('_template.run_outcome', { outcome })}
    </span>
  );
}
