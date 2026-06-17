// Onboarding use-case catalog (T-407 — step 2 picker + step 3 nudge).
//
// Single source of truth for the use-case options shown on the picker step
// and the tool/category they nudge toward on the final step.
//
// Design notes:
//   - `id` is the value persisted to the backend (`useCase`). Keep these
//     stable — they are analytics dimensions and the resume key.
//   - `categorySlug` maps the pick to a REAL catalog category slug (see
//     nexvert-backend seed: ai | code | file | image | json | media | svg |
//     text). The nudge step resolves this against the live `useToolsCatalog`
//     payload and falls back to `/tools` if the category isn't present, so a
//     catalog reshuffle can never produce a dead CTA.
//   - `icon` is a lucide icon name resolved via `resolveIcon` (same registry
//     the sidebar / catalog use).
//   - Copy is i18n-keyed: `onboarding.use_case.<id>.{label,description}` and
//     the nudge CTA `onboarding.use_case.<id>.cta`.

export interface OnboardingUseCase {
  /** Stable id persisted as `useCase` + used as an analytics dimension. */
  id: string;
  /** lucide icon name (resolved via resolveIcon). */
  icon: string;
  /** Catalog category slug the nudge points at; `null` → catalog home. */
  categorySlug: string | null;
}

/** Fallback used when no use-case is picked (skip-to-nudge / unknown id). */
export const DEFAULT_USE_CASE_ID = 'other';

// Ordered for the picker grid. Aligned with the live catalog categories so
// every pick lands on a populated destination.
export const ONBOARDING_USE_CASES: readonly OnboardingUseCase[] = [
  { id: 'file', icon: 'FileText', categorySlug: 'file' },
  { id: 'image', icon: 'Image', categorySlug: 'image' },
  { id: 'code', icon: 'Code', categorySlug: 'code' },
  { id: 'ai', icon: 'Sparkles', categorySlug: 'ai' },
  { id: 'text', icon: 'Type', categorySlug: 'text' },
  { id: 'other', icon: 'LayoutGrid', categorySlug: null },
] as const;

export function findUseCase(id: string | null | undefined): OnboardingUseCase {
  const match = id ? ONBOARDING_USE_CASES.find((u) => u.id === id) : undefined;
  // Non-null assertion is safe: DEFAULT_USE_CASE_ID is always in the list.
  return match ?? ONBOARDING_USE_CASES.find((u) => u.id === DEFAULT_USE_CASE_ID)!;
}
