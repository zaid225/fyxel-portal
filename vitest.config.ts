// Vitest config (T-416 — portal slice; PRD-33 §4 + §9).
//
// Why a sibling `vitest.config.ts` rather than extending `vite.config.ts`:
//   - Keeps the production Vite bundle tree-shake-free of test plumbing
//     (`jsdom`, `@testing-library/*` are devDeps; we never want them to
//     leak into the SPA chunk graph).
//   - Lets `pnpm test` run without ever loading the Tailwind plugin, which
//     scans the entire `src/` tree on each invocation and adds ~1.5s to
//     cold-start — a non-trivial cost for the <30s gate in PRD-33 §9.1.
//   - The React plugin is still loaded so JSX/TSX transform works in tests,
//     but Tailwind + the dev-only proxy are deliberately omitted.
//
// Coverage:
//   - Provider is `v8` (matches the sibling backend repo's choice).
//   - `include` is scoped to `src/**/*.{ts,tsx}` so we never measure
//     coverage of `node_modules`, `dist`, or the Playwright e2e tree.
//   - `exclude` removes generated/auto-typed files, theme tokens (data
//     blocks, not logic), and the app entrypoint (`main.tsx`) which is
//     exercised by Playwright, not Vitest.
//
// Per PRD-33 §9: `pnpm test` must run in <30s. With only the seeded unit
// tests today this is trivially met; the budget exists to keep the suite
// fast as it grows. Component tests that need a real router or Clerk
// provider should mock those at the boundary rather than spinning up the
// full app graph (see `src/test/setup.ts` for the planned mocks).

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // Playwright owns end-to-end; never let Vitest pick up its specs.
    exclude: ['node_modules', 'dist', 'tests/**', 'playwright.config.ts'],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/test/**',
        'src/main.tsx',
        'src/vite-env.d.ts',
        'src/**/*.d.ts',
        'src/lib/themes/**',
        'src/lib/permissions.ts', // byte-identical mirror; tested in backend
      ],
    },
  },
});
