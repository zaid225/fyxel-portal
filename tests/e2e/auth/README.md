# Auth E2E suite (T-SEC-19 + AUTH-INIT-14)

The six T-SEC-19 auth lifecycle paths PLUS the AUTH-INIT-14 full-browser
signup→verify→login→logout→login-again sequence, as Playwright specs that
**skip cleanly unless `E2E_BASE_URL` is set**:

| Spec | Task / Path(s) | What it asserts |
|---|---|---|
| `forgot-password.spec.ts` | T-SEC-19 #1 | Request a reset code → "Check your inbox" card (Tier A); consume code + set new password (Tier B, needs a mailbox-read). |
| `change-password.spec.ts` | T-SEC-19 #2 | Signed-in PasswordChangeForm expands, validates mismatch, and (opt-in) changes the password. |
| `mfa-enroll.spec.ts` | T-SEC-19 #3 | Enable MFA → TotpEnrollDialog scan state → (opt-in) verify a TOTP code → recovery codes. |
| `mfa-challenge.spec.ts` | T-SEC-19 #4 | MFA-on-login. **Documents that the portal Login has no second-factor UI yet** — asserts the current "additional verification required" guard + `fixme` for the full flow. |
| `session-lifecycle.spec.ts` | T-SEC-19 #5, #6 | Sessions list + revoke-all dialog; forced `session.expired` → `/login`; logout → re-login round-trip. |
| `signup-lifecycle.spec.ts` | AUTH-INIT-14 | Browser front half of the lifecycle: drive the real `<Signup>` form → email-verify step (Tier A, always runs); (opt-in) consume the code → `/dashboard` → logout → login-again (Tier B). The backend HTTP surface of the same lifecycle is in `nexvert-backend/tests/smoke/auth-lifecycle.smoke.test.ts`. |

All specs latch on `data-testid` markers that the components carry **specifically for this suite**
(PasswordChangeForm, MfaSection, TotpEnrollDialog, SessionsList).

## Running

```bash
# Skips everything (suite still green) — proves the specs compile + gate:
pnpm test:e2e tests/e2e/auth

# Against the local dev server + a Clerk TEST instance:
E2E_BASE_URL=http://localhost:5173 \
CLERK_TEST_EMAIL=qa@nexvert.test \
CLERK_TEST_PASSWORD='…' \
VITE_CLERK_PUBLISHABLE_KEY=pk_test_… \
CLERK_SECRET_KEY=sk_test_… \
PLAYWRIGHT_BASE_URL=http://localhost:5173 \
pnpm test:e2e tests/e2e/auth

# Against staging/preview: point E2E_BASE_URL + PLAYWRIGHT_BASE_URL at the preview origin.
```

> `E2E_BASE_URL` is the **gate** (run vs skip). `PLAYWRIGHT_BASE_URL` is the **target** Playwright
> navigates to (default `http://localhost:5173`). Set both to the same origin when running against a
> deployed preview; locally you only need `E2E_BASE_URL` to flip the gate on.

## Test-account / fixture strategy (operator wiring)

| Env var | Purpose | Unlocks |
|---|---|---|
| `E2E_BASE_URL` | Gate — when set the auth specs run. | All auth specs |
| `PLAYWRIGHT_BASE_URL` | Origin Playwright targets (default localhost:5173). | navigation |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk **test** publishable key the app reads. | signed-in paths |
| `CLERK_SECRET_KEY` | Clerk **test** secret — lets `@clerk/testing` mint a testing-token (bypass bot protection). | recommended |
| `CLERK_TEST_EMAIL` / `CLERK_TEST_PASSWORD` | A seeded Clerk **test** user with password strategy. | change-password, mfa-enroll, session-lifecycle |
| `CLERK_RESET_EMAIL` | Address used for the forgot-password request leg. | forgot-password Tier A |
| `CLERK_RESET_CODE` | The 6-digit reset code, read from a mailbox fixture. | forgot-password Tier B |
| `CLERK_RESET_NEW_PASSWORD` | New password to set in the reset consume-leg. | forgot-password Tier B |
| `CHANGE_PASSWORD_DESTRUCTIVE=1` + `CHANGE_PASSWORD_NEW` | Opt in to actually rotating the test user's password. | change-password submit |
| `MFA_ENROLL_VERIFY=1` + (`MFA_ENROLL_TOTP_CODE` or injected `__nexvertTotp`) | Opt in to actually enabling MFA + a way to produce a valid TOTP code. | mfa-enroll verify |
| `MFA_USER_EMAIL` / `MFA_USER_PASSWORD` | A test user that ALREADY has MFA enabled. | mfa-challenge current-contract |
| `SIGNUP_EMAIL_DOMAIN` (or `SIGNUP_EMAIL`) | Mailbox/catch-all domain a fresh signup email is minted under (default `nexvert.test`). Tier A only needs the gate. | signup-lifecycle Tier A |
| `SIGNUP_VERIFY=1` + `SIGNUP_VERIFY_CODE` | Opt in to the destructive verify+login-again legs (creates a real Clerk user) + the 6-digit code from a mailbox fixture. | signup-lifecycle Tier B |
| `SIGNUP_PASSWORD` / `SIGNUP_FIRST_NAME` / `SIGNUP_LAST_NAME` | Override the seeded signup credentials (optional; sane defaults). | signup-lifecycle |

### Reading the reset code (forgot-password Tier B)
Clerk delivers the reset code by email. For unattended CI, route `CLERK_RESET_EMAIL` to a mailbox you can
read programmatically (Mailosaur, Mailpit, a Clerk-test catch-all, or the Clerk dashboard for a single user),
read the latest code, and export it as `CLERK_RESET_CODE` before the spec runs. Until that is wired, Tier B
skips and Tier A still proves the request path.

### Reading the verification code (signup-lifecycle Tier B)
Identical constraint to the reset code: Clerk emails a 6-digit `email_code` after `signUp.create()`. For
unattended CI, mint the signup under a readable catch-all (`SIGNUP_EMAIL_DOMAIN`), read the latest code from
that mailbox, and export it as `SIGNUP_VERIFY_CODE` with `SIGNUP_VERIFY=1` before the spec runs. The Tier B
leg is **destructive** — it creates a real Clerk user — so it stays opt-in; Tier A (form → verify-step
transition) always runs when `E2E_BASE_URL` is set and proves the `signUp.create()` path. **Real Google OAuth
signup cannot run unattended** (Google-hosted consent) — exercise it via manual QA, same as the Drive OAuth
round-trip.

### Producing a TOTP code (mfa-enroll / mfa-challenge)
Two options:
1. **`MFA_ENROLL_TOTP_CODE`** — a sidecar service computes the current code from the enrolment secret and
   exports it just-in-time. Simplest for CI.
2. **`window.__nexvertTotp(secret)`** — inject a small RFC-6238 TOTP function via Playwright
   `page.addInitScript` (WebCrypto HMAC-SHA1) and let the spec read the on-screen secret + compute the code
   in-page. The spec already calls `window.__nexvertTotp` when no precomputed code is supplied.

> Both MFA verify legs are **destructive** (they permanently enable MFA on the user) and gated behind
> `MFA_ENROLL_VERIFY=1`. Use a dedicated throwaway test user, or disable MFA again afterward.

## Why these skip instead of mocking
Auth is the one surface where a mock would lie: `SessionExpiryListener` treats Clerk's `isSignedIn` as the
source of truth and would overwrite any forced Zustand state on the next render (see
`tests/visual/header/README.md`). So we drive a **real Clerk test instance** end to end and gate on env.
