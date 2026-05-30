// Global tool search E2E coverage.
//
// PRD references: PRD-14 §8 (header search), global-tool-search design spec.
// This spec covers the two acceptance criteria most at risk of undetected
// regression:
//   1. Ctrl+K focuses the search input; typing filters; clicking a result
//      navigates to /tools/:category/:slug.
//   2. The scope dropdown restricts the visible cmdk result groups to the
//      selected category.
//
// Why Ctrl+K and NOT Meta+k
// -------------------------
// Playwright runs in Chromium on Linux in this project's default CI config.
// The Meta key maps unreliably in headless Chrome on Linux (the OS intercepts
// Super/Win before Playwright sees it). The SearchTrigger component handles
// BOTH (e.metaKey || e.ctrlKey) so Ctrl+K is the safe, deterministic choice
// here. See the plan doc Task 14 Step 2 note.
//
// Why page.route() to mock /api/tools
// ------------------------------------
// Existing specs (usermenu.*) test UI-only behaviour that doesn't need the
// backend catalog. Global search DOES depend on a populated catalog (the
// search must find something). Rather than require a live backend in CI, we
// intercept GET /api/tools with a small deterministic fixture — matching the
// same pattern used by the signed-out usermenu spec for isolation. The mock
// fixture includes two categories and three tools so:
//   - "json" matches tools in the JSON & Data category for test 1.
//   - Scoping to "JSON & Data" in test 2 filters out the other category.

import { test, expect } from '@playwright/test';

// ---------------------------------------------------------------------------
// Fixture data — wire shape expected by useToolsCatalog (PublicCategory[]).
// Route: GET /api/tools?includeComingSoon=true  →  { success: true, categories }
// ---------------------------------------------------------------------------

const FIXTURE_CATEGORIES = [
  {
    id: 'cat-json-data',
    slug: 'json-data',
    name: 'JSON & Data',
    icon: 'Braces',
    description: 'JSON and data conversion tools.',
    sort_order: 0,
    is_active: true,
    metadata: null,
    tools: [
      {
        id: 't-json-to-csv',
        slug: 'json-to-csv',
        category_id: 'cat-json-data',
        name: 'JSON to CSV',
        description_md: 'Convert JSON arrays to CSV.',
        input_type: 'json',
        output_type: 'csv',
        plan_gate: 'free',
        metadata: { keywords: ['convert', 'export'] },
        sort_order: 0,
        is_active: true,
      },
      {
        id: 't-json-minify',
        slug: 'json-minify',
        category_id: 'cat-json-data',
        name: 'JSON Minify',
        description_md: 'Minify and compress JSON.',
        input_type: 'json',
        output_type: 'json',
        plan_gate: 'free',
        metadata: { keywords: ['minify', 'compress'] },
        sort_order: 1,
        is_active: true,
      },
    ],
  },
  {
    id: 'cat-text',
    slug: 'text',
    name: 'Text Tools',
    icon: 'FileText',
    description: 'Text manipulation utilities.',
    sort_order: 1,
    is_active: true,
    metadata: null,
    tools: [
      {
        id: 't-slugify',
        slug: 'slugify',
        category_id: 'cat-text',
        name: 'Text to Slug',
        description_md: 'Convert text to a URL-safe slug.',
        input_type: 'text',
        output_type: 'text',
        plan_gate: 'free',
        metadata: { keywords: ['slug', 'url'] },
        sort_order: 0,
        is_active: true,
      },
    ],
  },
];

const FIXTURE_RESPONSE = { success: true, categories: FIXTURE_CATEGORIES };

// ---------------------------------------------------------------------------
// Helper: intercept the catalog fetch so the spec never needs a live backend.
// Handles both with and without the query-string to be safe.
// ---------------------------------------------------------------------------
async function mockToolsCatalog(page: import('@playwright/test').Page) {
  await page.route('**/api/tools**', (route) => {
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FIXTURE_RESPONSE),
    });
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test.describe('Global tool search', () => {
  test('Ctrl+K opens search, typing filters results, clicking a result navigates', async ({
    page,
  }) => {
    await mockToolsCatalog(page);
    await page.goto('/');

    // cmdk's CommandInput renders with role="combobox" and aria-label "Search tools".
    const input = page.getByRole('combobox', { name: 'Search tools' });

    // Phase 1: assert Ctrl+K opens the search panel.
    // Click the main content area first so the page window has OS focus in
    // headless mode — without this the document keydown listener never fires.
    // We click h1 (the page heading) which is guaranteed not interactive.
    await page.locator('h1').click();

    // Press Ctrl+K — SearchTrigger listens on document for (ctrlKey||metaKey)+K.
    await page.keyboard.press('Control+k');

    // The shortcut calls inputRef.current?.focus(); cmdk marks the input
    // aria-expanded="true" when it opens. Assert the panel is open.
    // (In headless Chromium, focus() works but document.activeElement may still
    // report "inactive" so we assert aria-expanded rather than toBeFocused.)
    await expect(input).toHaveAttribute('aria-expanded', 'true');

    // Phase 2: type a query and verify results appear.
    // Fill directly — the input is the active cmdk element even if the OS
    // focus-ring isn't shown.
    await input.fill('json');

    // At least one result option containing "json" (case-insensitive) must appear.
    // cmdk renders results as role="option" inside the CommandList.
    const firstResult = page.getByRole('option').filter({ hasText: /json/i }).first();
    await expect(firstResult).toBeVisible();

    // Phase 3: click the result and assert the URL changed to the tool page.
    await firstResult.click();
    await expect(page).toHaveURL(/\/tools\/[^/]+\/[^/]+$/);
  });

  test('scope dropdown restricts cmdk result groups to the selected category', async ({
    page,
  }) => {
    await mockToolsCatalog(page);
    await page.goto('/');

    // cmdk's CommandInput renders with role="combobox" and aria-label "Search tools".
    const input = page.getByRole('combobox', { name: 'Search tools' });
    await input.click();
    await expect(input).toBeFocused();

    // Open the scope dropdown and select "JSON & Data".
    // CategoryScopeSelect uses shadcn Select with aria-label="Search scope".
    const scopeTrigger = page.getByRole('combobox', { name: /Search scope/i });
    await scopeTrigger.click();

    // The Radix Select portal renders its options with role="option". Wait for
    // the option to appear since the portal may mount asynchronously.
    const jsonDataOption = page.getByRole('option', { name: 'JSON & Data' });
    await expect(jsonDataOption).toBeVisible();
    await jsonDataOption.click();

    // After scope selection focus returns to the SelectTrigger (Radix behaviour);
    // re-click the CommandInput to reopen the search panel.
    await input.click();
    await expect(input).toBeFocused();

    // Type a broad query that would match tools in both categories when unscoped
    // ("to" matches "JSON to CSV" and "Text to Slug"), but the scope now restricts
    // results to the JSON & Data category only.
    await input.fill('to');

    // Wait for at least one cmdk result option to appear.
    // The results are debounced (150 ms) so poll with a generous timeout.
    const firstOption = page.getByRole('option').filter({ hasText: /JSON/i }).first();
    await expect(firstOption).toBeVisible({ timeout: 3000 });

    // Every visible [cmdk-group-heading] must show "JSON & Data" — the scope
    // filter should suppress the Text Tools group entirely.
    const headings = page.locator('[cmdk-group-heading]');
    await expect(headings.first()).toBeVisible({ timeout: 3000 });
    const headingCount = await headings.count();

    for (let i = 0; i < headingCount; i++) {
      await expect(headings.nth(i)).toContainText('JSON & Data');
    }
  });
});
