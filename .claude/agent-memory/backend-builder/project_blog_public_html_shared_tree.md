---
name: blog-public-html-shared-tree
description: fyxel-backend blog batches co-edit src/services/blog/public-html.ts across parallel agents in ONE shared working tree — path-scoped commits of it can bundle coupled structured-data.ts changes
metadata:
  type: project
---

During blog "batch" work, multiple agents edit `src/services/blog/public-html.ts`
concurrently in the SAME working tree (not isolated worktrees). Observed
2026-07-16: while doing a design pass scoped to public-html.ts, another agent's
uncommitted edit appeared mid-session — `buildPostJsonLdFromRow(row, baseUrl)`
(2-arg) — coupled to their uncommitted `structured-data.ts` (the matching 2-arg
signature) and `public.ts` cache-header work.

**Why:** parallel blog agents share the tree; edits interleave inside the same file.

**How to apply:** before a "path-scoped commit touching ONLY public-html.ts",
run `git diff HEAD src/services/blog/public-html.ts` and check for hunks you did
NOT write. If present (e.g. a changed `buildPostJsonLdFromRow` arity), do NOT
commit public-html.ts standalone — it would bundle another agent's partial change
or break the build (call site without its signature). Leave your changes in the
tree and let the owning/deploying agent commit the coherent set. The
two-CSS-vocabulary rule (SHELL_CSS default tokens `--bg/--fg/--accent/--rule/--card`
in public-html.ts vs themed `var(--background/foreground/primary/border)` — the
default path asserts `--bg:#` present + `var(--background)` ABSENT, themed asserts
the inverse) can be honored entirely inside public-html.ts via a `THEMED_ENHANCE_CSS`
const appended after THEMED_BASE_CSS in renderShell — no need to edit layouts.ts.
Author-page links need the claimed `users.username` handle (NOT
`author_display.username`, which is a display-name snapshot) — thread it as an opt.
