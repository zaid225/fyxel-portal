import { FLAG_DEFAULTS, type FeatureFlagKey } from '@/lib/feature-flags';

/**
 * Reads the current value of a Nexvert feature flag.
 *
 * **Pre-PRD-30 (current behaviour):** returns the static default from
 * `FLAG_DEFAULTS` — no network call, no caching, no targeting. This makes
 * the hook safe to call from any render path (no Suspense boundary, no
 * QueryClient required) and keeps the bundle SDK-free.
 *
 * **Post-PRD-30:** the body of this hook will be replaced with the
 * TanStack Query implementation from PRD-30 §5:
 *
 * ```ts
 * const { data } = useQuery({
 *   queryKey: ['flag', key],
 *   queryFn: () => fetch(`/api/flags/${key}`).then((r) => r.json()),
 *   staleTime: 60_000,
 * });
 * return data?.enabled ?? FLAG_DEFAULTS[key] ?? defaultValue;
 * ```
 *
 * Call sites do NOT need to change — the signature is stable. Consumers
 * MUST pass a `FeatureFlagKey` literal (compile-time enforced) so the
 * future `pnpm lint:flags` script can statically prove that every
 * `useFlag('foo')` corresponds to a row in the backend `feature_flags`
 * table (PRD-30 §8 acceptance criterion).
 *
 * @param key - one of the keys from `FEATURE_FLAGS` in `lib/feature-flags.ts`
 * @param defaultValue - fallback if neither the runtime evaluator nor the
 *   static `FLAG_DEFAULTS` map answers (e.g. a brand-new flag mid-deploy).
 *   Currently unused since every key has an entry in `FLAG_DEFAULTS`, but
 *   kept in the signature for PRD-30 parity.
 */
export function useFlag(key: FeatureFlagKey, defaultValue = false): boolean {
  return FLAG_DEFAULTS[key] ?? defaultValue;
}
