// Global jest-dom matcher augmentation for the type-checker (2026-06-03).
//
// Why this file exists
// ────────────────────────────────────────────────────────────────────────
// The runtime matchers (`toBeInTheDocument`, `toHaveTextContent`, …) are
// registered once per test worker in `src/test/setup.ts`. But the *types*
// for those matchers were only loaded via `tsconfig.test.json`'s `types`
// array. That makes them invisible to any other project that happens to
// type-check a `*.test.tsx` file — most notably the IDE's TypeScript
// language server, which does not always route an open test file to the
// test project. The symptom was a wall of phantom
// `Property 'toBeInTheDocument' does not exist on type 'Assertion'` errors
// in the editor even though `tsc -p tsconfig.test.json` reported zero.
//
// A single ambient `.d.ts` (picked up by `tsconfig.app.json`'s `src`
// include — it is not a `*.test.*` / `*.spec.*` / `src/test` path, so the
// app project's test-exclusion does not drop it) makes the jest-dom
// `Assertion` augmentation global, so the matchers resolve no matter which
// project compiles the test file. This is the pattern documented by
// @testing-library/jest-dom for Vitest.
//
// Type-only import: it augments `vitest`'s `Assertion` interface and emits
// no JavaScript, so it has zero effect on the production bundle.
import '@testing-library/jest-dom/vitest';
