---
name: comment-count-two-writers
description: tool_engagement_snapshots.comment_count has two competing cron writers with different definitions — known divergence, flagged not fixed
metadata:
  type: project
---

`tool_engagement_snapshots.comment_count` (nexvert-backend) is written by TWO
crons with DIFFERENT definitions, so the value oscillates:

- `*/5 * * * *` `refresh-engagement` (`src/routes/cron/refresh-engagement.ts`)
  sets it to ALL visible non-deleted comments (`status='visible' AND
  deleted_at IS NULL`, replies INCLUDED).
- `0 4 * * *` `comment-counters-reconcile`
  (`src/routes/cron/comment-counters-reconcile.ts`, added 2026-06-04) sets it
  to TOP-LEVEL only (adds `parent_id IS NULL`) per the comments-at-scale brief.

**Why:** The `tools` table has NO `comment_count` column (the brief assumed it
did — it doesn't); the snapshot table is the only cached-count home, and the
comment list dropped its live `COUNT(*)` when it went keyset (2026-06-04), so
the FE/catalog reads this cached value.

**How to apply:** If asked to "fix the comment count flapping" or to unify the
definition, the real fix is upstream — decide ONE definition (top-level vs
all-visible) and make `refresh-engagement` use it too. Do NOT just change one
cron. Flagged for the comments-at-scale owner; left divergent on purpose
because changing the 5-min refresh's semantics also moves the admin engagement
+ trending surfaces that read the same column.
