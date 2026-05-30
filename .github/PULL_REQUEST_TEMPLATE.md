<!--
nexvert-portal pull request template.
Keep PRs scoped to one epic / one concern. See CLAUDE.md → "i18n governance (PRD-19)"
and planning/003-batch-03-engagement-i18n/prd-19-shared-ui-copy-governance.md before
adding any user-visible UI.
-->

## Summary

<!-- 1–3 sentences. What does this PR do, and why? Reference the task ID (e.g. T-280). -->

## Changes

<!-- Bullet list of meaningful changes. Prefer files-touched-by-concern over a raw diff list. -->

-
-

## Linked task / PRD

<!-- Link the planning entry this PR closes. Example: planning/003-batch-03-engagement-i18n/prd-19-shared-ui-copy-governance.md#T-280 -->

- Epic:
- PRD:

## Screenshots / screencasts

<!-- For UI changes, drop before/after screenshots, a short loom, or a sentence explaining why visuals aren't applicable. Tool-runner changes should include a screencast in at least one of the three locales (en-US / es-ES / hi-IN). -->

---

## i18n review checklist (PRD-19 §7)

> Every PR touching `src/**/*.tsx` must clear all five items. Reviewers double-check the
> diff even when CI is green — false-negative allowlist abuse is the failure mode the
> guardrails can't catch.

- [ ] **No string literals in display surfaces.** No hardcoded English in JSX text nodes, `<Button>` children, `<DialogTitle>` children, etc. Use `t('namespace.key')` or `<Trans>`.
- [ ] **Display-text props are i18n-resolved.** `label`, `description`, `placeholder`, `title`, `tooltip`, `helperText`, `errorMessage`, `aria-label`, `aria-description` are either a `t()` call or a prop whose name ends in `Key` / `Title` / `Description` / `Label` / `Placeholder` / `Message` / `Tooltip`.
- [ ] **New shared components follow the contract.** Any component added under `src/components/**` uses the `*Key` prop pattern (caller passes key, component resolves) or calls `useTranslation()` internally — never accepts raw English props.
- [ ] **Form validation messages reference i18n keys.** Zod schemas pass the i18n key as the `message` (e.g. `z.string().min(1, { message: 'common.errors.required' })`); a resolver maps keys → translations at render time.
- [ ] **Backend errors render via `t('errors.<CODE>')`.** Toast/banner copy for `{ success: false, error: '<CODE>' }` responses always uses `t('errors.<CODE>', { defaultValue: '<CODE>' })` — never a handwritten English string in the hook or tool-runner failure UI.

## i18n locale + key hygiene

- [ ] New keys added to `public/locales/en-US/<namespace>.json`.
- [ ] Mirrored verbatim to `public/locales/es-ES/<namespace>.json` + `public/locales/hi-IN/<namespace>.json` — portal serves all three locales as first-class (unlike admin chrome which is English-only at MVP per OQ-18a).
- [ ] Paired `_meta.json` `pendingKeys` lists updated for any new pending mirror.
- [ ] No new entries added to `nexvert-backend/scripts/lint-i18n.allow.json`. (Allowlist shrinks monotonically post T-281.)
- [ ] If any `errors.<CODE>` key was added, the backend `ErrorCode` enum entry exists in `nexvert-backend/src/errors/service-error.ts` (or backend ticket linked).

## Other portal guardrails

- [ ] Every new authenticated route is wrapped in `<PermissionGuard required={[PERMISSIONS.XYZ]}>` (or `<ProtectedRoute>` for plain signed-in gating).
- [ ] No FE-only permission gating — backend `requirePermission` is authoritative; FE only disables / hides for UX clarity.
- [ ] `src/lib/permissions.ts` is byte-identical to the backend + admin copies. (CI `lint:permissions-sync` enforces.)
- [ ] Tool-runner surfaces render the canonical `tool.slug` somewhere visible (URL, copy-link button, slug chip) — PRD-19 §25 tool-safety contract.
- [ ] No tool runner imports from converters/runtime internals — runners consume `/api/tools/run` over HTTP. Tool runtime stays on the worker.
- [ ] Telemetry events use canonical event names (`tool.view`, `tool.run.started`) — never localized event names, never localized property keys.

## Verification

- [ ] `pnpm typecheck` clean.
- [ ] `pnpm build` clean.
- [ ] `pnpm lint:i18n` clean (or N/A — explain).
- [ ] Manually exercised the surface in `pnpm dev` (note any branches you couldn't test).
- [ ] For tool-runner changes: tested at least one round-trip in en-US **plus** spot-checked the locale switcher renders the new strings without a console missing-key warning in either es-ES or hi-IN.

<!--
After merge: if this PR adds a permission key, the next iteration on `nexvert-backend`
and `nexvert-admin` will fail their permissions-sync lint until they mirror. Open the
follow-up PR(s) in the same hour to keep the three repos byte-identical.
-->
