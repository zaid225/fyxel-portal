# Security Policy

We take the security of Fyxel seriously. This document describes how to report
a vulnerability and what you can expect from us. (PRD-22 — Secret Hygiene &
Vulnerability Disclosure.)

## Reporting a vulnerability

- **Email:** [sec@fyxel.com](mailto:sec@fyxel.com)
- **Web:** https://app.fyxel.com/security/report
- **Encrypted reports:** PGP key at https://app.fyxel.com/.well-known/sec-pgp.asc
- Machine-readable policy: [`/.well-known/security.txt`](https://app.fyxel.com/.well-known/security.txt) (RFC 9116) — served from this app's `public/.well-known/security.txt`.

Please include enough detail to reproduce: affected URL/endpoint, steps, impact,
and any PoC. **Do not** include third-party secrets or another user's data in
your report.

## Scope

**In scope**

- The production web app (`app.fyxel.com`), the admin console, and the backend API.

**Out of scope**

- Third-party providers we depend on (Cloudflare, Clerk, Razorpay, OpenRouter,
  Postmark) — report those to the respective vendor.
- Findings requiring physical access, social engineering of our staff, or DoS /
  volumetric testing.
- Automated scanner output without a demonstrated, exploitable impact.

## Safe harbor

We will not pursue or support legal action against researchers who, in good
faith, discover and report vulnerabilities in accordance with this policy. Act
in good faith, avoid privacy violations and service degradation, and only
interact with accounts you own or have explicit permission to test.

## Coordinated disclosure

We follow a **90-day** coordinated-disclosure window from the time a fix is
shipped. Longer windows (up to 180 days) are available for fixes requiring
architectural changes — we'll agree the timeline with you at triage.

## Response targets

| Severity | Acknowledge | Triage | Fix target |
|---|---|---|---|
| Critical (RCE, auth bypass, mass data leak) | < 24h | < 48h | < 7d |
| High (account takeover, privilege escalation) | < 48h | < 4d | < 30d |
| Medium (XSS, CSRF, info disclosure) | < 5d | < 10d | < 60d |
| Low | best-effort | best-effort | best-effort |

## Recognition

Valid reports are credited (with your consent) on our
[hall of fame](https://app.fyxel.com/security/hall-of-fame). Cash bounties are not
offered at this stage.

## For contributors: secret hygiene

This repository runs [`gitleaks`](https://github.com/gitleaks/gitleaks) in CI
(`gitleaks-ci`) and via a pre-commit hook (config: [`.gitleaks.toml`](./.gitleaks.toml)).
Never commit credentials — keep all secrets in environment variables (Cloudflare
Pages env / local `.env*`, which are gitignored).
