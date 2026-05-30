// FeatureGate — declarative feature-flag wrapper (T-413, PRD-30 §5).
//
// Mirrors the `PermissionGuard` shape so authors who already understand
// the permission-gating pattern can drop flag-gating into the same JSX
// without context switch.
//
//   <FeatureGate flag={FEATURE_FLAGS.NX_ORGS_ENABLED}>
//     <WorkspaceSwitcher />
//   </FeatureGate>
//
//   <FeatureGate
//     flag={FEATURE_FLAGS.NX_ORGS_ENABLED}
//     fallback={<UpgradePrompt />}
//   >
//     <CreateOrgDialog />
//   </FeatureGate>
//
// ──────────────────────────────────────────────────────────────────────────
// vs PermissionGuard — when to use which
// ──────────────────────────────────────────────────────────────────────────
//
//   <PermissionGuard permission="X">  →  "CAN this user do X?" identity gate.
//                                        Stable, RBAC-owned, 403 on the API.
//
//   <FeatureGate flag="X">             →  "IS feature X live?" product gate.
//                                        Temporary, product-owned, 200 with
//                                        `{ enabled: false }` from the API.
//
// PRD-30 §2 codifies the decision rule. Use `PermissionGuard` for "this
// admin role can access /admin"; use `FeatureGate` for "the new pricing
// page is rolling out to 25% of users".
//
// ──────────────────────────────────────────────────────────────────────────
// Loading behaviour
// ──────────────────────────────────────────────────────────────────────────
//
// Unlike `PermissionGuard`, this component does NOT expose a `showLoading`
// prop and does NOT render a spinner while the bulk flag request is in
// flight. Rationale:
//   - `useFlag` resolves synchronously through `FLAG_DEFAULTS` while the
//     network is pending, so there is no observable "loading" state for
//     the caller.
//   - Showing a spinner where a feature is *opt-in* (i.e. defaults to
//     false) would flash a control the user is not entitled to see — the
//     opposite of the desired UX.
//   - PRD-30 §5 explicitly classifies flags as "low-latency, fail-safe"
//     reads; a spinner contradicts that intent.

import type { ReactNode } from 'react';
import { useFlag } from '@/hooks/useFlag';
import type { FeatureFlagKey } from '@/lib/feature-flags';

interface FeatureGateProps {
  /** Required flag key. MUST be a literal from `FEATURE_FLAGS`. */
  flag: FeatureFlagKey;
  /**
   * Rendered when the flag is FALSE (or the runtime evaluator has not yet
   * answered and the static default is false). Defaults to `null` —
   * gating hides the children entirely.
   */
  fallback?: ReactNode;
  /** Children rendered when the flag is TRUE. */
  children: ReactNode;
  /**
   * Inverse mode — render `children` when the flag is FALSE. Useful for
   * "show the legacy UI until the new one is on" rollouts where the
   * fallback is the new code path (not the other way around).
   *
   * Default: `false`.
   */
  inverse?: boolean;
}

export function FeatureGate({
  flag,
  fallback = null,
  children,
  inverse = false,
}: FeatureGateProps) {
  const enabled = useFlag(flag);
  const show = inverse ? !enabled : enabled;
  return <>{show ? children : fallback}</>;
}
