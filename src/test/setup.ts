// Vitest global setup (T-416 — portal slice).
//
// Loaded once per test worker via `vitest.config.ts → test.setupFiles`.
// Responsibilities:
//   1. Register `@testing-library/jest-dom` matchers so component tests can
//      assert `expect(node).toBeInTheDocument()` etc. without per-file
//      import noise.
//   2. Auto-cleanup React Testing Library renders between tests so the
//      JSDOM document stays clean (prevents cross-test state leaks).
//
// Intentionally NOT here yet:
//   - A Clerk mock (`vi.mock('@clerk/clerk-react', …)`) — component tests
//     that need auth will mock at the file level so the contract is
//     visible to the reader. A global mock would silently flip auth state
//     for any future test that imports a Clerk-aware component.
//   - A TanStack Query client — same reason. Component tests that need
//     `useQuery` should wrap with `QueryClientProvider` per test.
//   - `matchMedia` / `ResizeObserver` polyfills — added per-test only
//     when a tested component actually depends on them, to keep the setup
//     surface small and the dependency graph honest.
//
// PRD-33 §9.1 budget: this file must not push `pnpm test` over the 30s
// cold-start gate. Today it's <50ms.

import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { useConsentStore } from '@/stores/consentStore';

// T-402 consent gate — global test default.
//
// `lib/telemetry.ts` gates every `capture()` on the `analytics` cookie
// category (privacy-default-deny). The existing suite has ~20 files that
// assert telemetry emission (tool runners, header, sharing) and predate the
// gate — they install a `window.posthog.capture` spy and expect it to fire.
// To keep that contract intact WITHOUT editing every spec, we grant analytics
// consent before each test by default, and reset after. The gate itself is
// exercised explicitly in `consentStore.test.ts` + `telemetry.consent.test.ts`,
// which call `reset()` / `rejectAll()` in their own per-test hooks (these run
// AFTER this global `beforeEach`, so those specs retain full control).
beforeEach(() => {
  useConsentStore.getState().acceptAll();
});

afterEach(() => {
  cleanup();
  useConsentStore.getState().reset();
  localStorage.clear();
});
