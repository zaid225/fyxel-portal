# Drive E2E suite (T-GDRIVE-93 — portal slice)

The ~9 critical Google Drive scenarios that exercise the **portal** Drive surface, as Playwright specs
that **skip cleanly unless `E2E_BASE_URL` is set**.

> **The admin slice is already done.** Scenario 8 (consent-gated moderation / connections view + axe)
> lives in `nexvert-admin/e2e/drive-admin-integration.spec.ts`. That spec's header explicitly delegates
> the picker/export/connect scenarios to *this* repo. This README + `drive-flows.spec.ts` are the portal half.

## Scenarios

| # | Scenario | Status here |
|---|---|---|
| 1 | connect → consent → callback | Covered — connect/start → callback → status flips connected. |
| 2 | import-from-Drive (picker) | Covered — `window.google.picker` stub + `/api/drive/picker-token` contract. |
| 3 | save-to-Drive (export) | Covered — `…/export-to-drive` returns a driveFileId. |
| 4 | scope-upgrade prompt | Covered — `/api/drive/scope-upgrade` → `{ url, added }`. |
| 5 | error/reconnect (invalid_grant) | Covered — status=`invalid_grant` → reconnect affordance. |
| 6 | bulk export | Covered — one export call per asset. |
| 7 | auto-export toggle | **Documented gap** — no portal toggle UI exists yet (`test.fixme`). |
| 8 | admin consent-gated moderation view | In the **admin repo**; portal asserts it does NOT expose it. |
| 9 | "non-Team 404" | **Reconciled** — Drive is Pro/Pro+/Team-gated; non-entitled surface = upgrade CTA + `403 DRIVE_PLAN_REQUIRED`, not a hard 404. We assert the real contract. |

## Fake-Google strategy (the seam)

Real Google OAuth + the Google Picker JS **cannot run unattended in CI** (Google-hosted consent, scripted
login is rate-limited + brittle, the picker is a cross-origin iframe). So `fixtures/google-mock.ts`:

1. **Route-mocks `/api/drive/*`** with Playwright `page.route` — `status`, `connect/start`, `disconnect`,
   `scope-upgrade`, `picker-token`, and `…/export-to-drive`. Envelopes match the FE's TanStack types
   (`{ success, data }` | `{ success:false, error }`).
2. **Stubs `window.google.picker`** via `addInitScript` so `useDrivePicker.open()` resolves a deterministic
   picked file instead of opening Google's iframe.

This is the **same rationale the admin repo adopted** (`nexvert-admin/e2e/helpers/drive-mocks.ts`): verify
the FE state machine + our backend contract, not Google's servers. The real OAuth round-trip + real byte
transfer (Node-owned) are covered by the backend manual smoke runbook (TST-GDRIVE-094/095), not here.

A spec mutates the returned `state` object to flip a response mid-test (e.g. `state.conn = 'invalid_grant'`,
`state.nextOpError = 'DRIVE_RECONNECT_REQUIRED'`) and reads `state.calls` to assert the contract was hit.

## Running

```bash
# Skips everything (suite still green):
pnpm test:e2e tests/e2e/drive

# Against local dev + a Clerk test instance:
E2E_BASE_URL=http://localhost:5173 \
CLERK_TEST_EMAIL=qa@nexvert.test CLERK_TEST_PASSWORD='…' \
VITE_CLERK_PUBLISHABLE_KEY=pk_test_… CLERK_SECRET_KEY=sk_test_… \
PLAYWRIGHT_BASE_URL=http://localhost:5173 \
pnpm test:e2e tests/e2e/drive
```

## Exercising export live (against a real backend)
The mocked `…/export-to-drive` proves the FE issues the call + renders the result. To exercise the **real**
byte path, point the suite at a preview deploy with a connected Drive test account, complete a media run so a
`SaveToDriveButton` renders, and click `data-testid="save-to-drive"`. Node downloads from R2 and pushes to
Drive; the success toast carries an "Open" deep link. This needs a real Google **test** account connected to
the seeded user — document the account in the ops runbook, not in env (it's an OAuth grant, not a secret).

## Test-account / fixture env

| Env var | Purpose |
|---|---|
| `E2E_BASE_URL` | Gate — when set, the Drive specs run. |
| `PLAYWRIGHT_BASE_URL` | Origin Playwright targets (default localhost:5173). |
| `CLERK_TEST_EMAIL` / `CLERK_TEST_PASSWORD` / `VITE_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` | Signed-in session (same as the auth suite). For scenario 9, use a user on a **non-entitled** plan to see the upgrade CTA, or a Pro/Team user to see connect. |
