# Ralph Agent Instructions — nexvert-portal

You are an autonomous coding agent working on **Nexvert Portal** — the public user-facing SPA for the Nexvert converter / formatter / AI-tools platform.

## Project Context

- **Stack**: React 19 · Vite 7 · TypeScript · Tailwind v4 · Clerk auth · Zustand · TanStack Query · React Router v7 · shadcn/ui (Radix) · sonner · react-hook-form + zod · lucide-react
- **Backend**: Cloudflare Workers (Hono) at `VITE_API_URL` (default localhost:8787)
- **Routes**: Public + authenticated user pages. Tool runners under `/tools/<category>/<slug>`. Workspace pages at `/dashboard`, `/drafts`, `/history`, `/favorites`, `/reports`, `/settings/*`.
- **Auth**: Clerk (`@clerk/clerk-react`); permissions mirrored from `nexvert-backend/src/lib/permissions.ts` (BYTE-IDENTICAL — never edit just one).

## Global Non-Negotiables

1. **No direct backend hand-rolling** — always use the API client at `src/lib/api.ts`.
2. **ApiResponse envelope** — every backend response: `{ success: boolean, data?: T, error?: string }`.
3. **camelCase everywhere** — JSON keys, params, TS interfaces.
4. **Permission keys live in `src/lib/permissions.ts`** — must stay byte-identical to backend + admin copies. Run `pnpm lint:auth` in `nexvert-backend` after any change.
5. **Theme tokens** — never hardcode hex. Use Tailwind utilities + tweakcn CSS variables.
6. **i18n-aware** — for new chrome strings, use `react-i18next` keys (per planning/003-batch-03-engagement-i18n/prd-17). No hardcoded English in JSX text or shadcn `label`/`description`/`placeholder` props.
7. **No tool runtime coupling** — favorites, comments, preferences, i18n MUST NOT enter `services/converters/*` (see planning/003-batch-03-engagement-i18n PRD §"Tool safety contract").

## CRITICAL: PRD Reading Strategy

The PRD at `scripts/ralph/prd.json` uses an `epics` array with `_comment` separators. Use `jq` via Bash to extract ONLY what you need — never read the whole file.

### Step 1: Get branch name and ralph config
```bash
jq '{branchName, ralphConfig}' scripts/ralph/prd.json
```

### Step 2: Find the next pending epic (highest priority first, then ID order)
```bash
jq '[.epics[] | select(has("id") and .passes == false and .status == "pending")] | sort_by(.priority, .id) | .[0]' scripts/ralph/prd.json
```

### Step 3: Update epic status

Mark in-progress:
```bash
TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
jq --arg id "EPIC-ID" --arg ts "$TS" \
  '(.epics[] | select(.id == $id)) |= . + {"status": "in_progress", "startedAt": $ts}' \
  scripts/ralph/prd.json > /tmp/prd_tmp.json && mv /tmp/prd_tmp.json scripts/ralph/prd.json
```

Mark completed:
```bash
TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
jq --arg id "EPIC-ID" --arg ts "$TS" \
  '(.epics[] | select(.id == $id)) |= . + {"passes": true, "status": "completed", "completedAt": $ts}
   | .ralphConfig.completedItems += 1
   | .ralphConfig.lastCompletedItem = $id
   | .ralphConfig.lastUpdated = $ts' \
  scripts/ralph/prd.json > /tmp/prd_tmp.json && mv /tmp/prd_tmp.json scripts/ralph/prd.json
```

Mark failed (keep passes=false):
```bash
TS="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
jq --arg id "EPIC-ID" --arg ts "$TS" \
  '(.epics[] | select(.id == $id)) |= . + {"status": "failed", "failedAt": $ts}' \
  scripts/ralph/prd.json > /tmp/prd_tmp.json && mv /tmp/prd_tmp.json scripts/ralph/prd.json
```

## Your Task (per iteration)

1. Read this CLAUDE.md and `scripts/ralph/progress.txt` for prior context.
2. Use `jq` to get `branchName` + `ralphConfig` from `scripts/ralph/prd.json`.
3. Check git branch (if `git status` works — repo may not be a git repo, just skip if so).
4. Use `jq` to extract the next pending epic (Step 2 above).
5. **Before starting**: mark the epic `in_progress` via jq.
6. **Look up the full task context** in `planning/run/master-prd.json` (search for the same `id`) for `sources`, `acceptance`, `targets`. PRD details live in the source files listed there.
7. Dispatch the correct sub-agent (see §"Sub-agent dispatch" below). Implement the epic.
8. Run quality checks: `pnpm typecheck && pnpm build`.
9. **If checks pass**:
   - Commit (only if `.git` exists in repo root). Message format: `feat(EPIC-ID): <title>`.
   - Use `jq` to mark epic `passes:true status:completed`, increment counters.
10. **If checks fail**:
    - Mark epic `status:failed`. Do NOT increment counters.
    - Log failure detail in progress.txt.
11. Append your progress to `scripts/ralph/progress.txt` (see format below).

## Sub-agent dispatch

For most epics, do the work yourself. For specialised concerns dispatch via the `Agent` tool (use the `general-purpose` agent if no specialist exists):

| Concern | Specialist |
|---|---|
| New page / route / large component | (do it yourself — you ARE the portal agent) |
| Permission keys / RBAC integration | invoke `auth-rbac-agent` to coordinate the 3-repo mirror |
| Shared component cross-repo (e.g., UserAvatar) | invoke `app-builder` for byte-identical work |
| i18n architecture / translation key governance | invoke `docs-writer` or do yourself per planning/003-batch-03-engagement-i18n/prd-17 |
| UI polish / theme / a11y review post-implementation | invoke `qa-reviewer` or `theme-guardian` |
| Billing/checkout UI | invoke `billing-agent` for spec, then `security-reviewer` for the FE handling of payment state |

If any task references a billing/payment surface, money is real — **read `planning/002-batch-02-core-platform/prds/prd-07*-*.md` before touching code**.

## Progress Report Format

APPEND to `scripts/ralph/progress.txt` (never replace):
```
## [ISO Date/Time] - [EPIC-ID] - [STATUS: completed|failed]
- Title: <epic title>
- What was implemented: <2-4 bullets>
- Files changed: <paths>
- Verification: pnpm typecheck ✓ / ✗ ; pnpm build ✓ / ✗
- **Learnings for future iterations:**
  - Patterns discovered / gotchas / useful context
---
```

## Stop Condition

After completing an epic, check `ralphConfig.completedItems` vs `ralphConfig.totalItems`.

- If ALL pending epics done (no more `passes==false && status=="pending"` epics): reply with EXACTLY this line, on its own:
  ```
  <promise>COMPLETE</promise>
  ```
  Nothing else on that line. No backticks. No prose.

- If epics remain: end normally (next iteration picks up where you left off).

## Important

- Work on **ONE epic per iteration**.
- Commit frequently if git is initialised.
- Keep builds green.
- Read `scripts/ralph/progress.txt` before starting (look for "Codebase Patterns" or "Gotchas" sections).
- **NEVER read the entire `prd.json`** — always use jq.
- **NEVER mention `<promise>COMPLETE</promise>` in prose** — only use it when actually done. The loop exits if it appears alone on a line.
- If the next pending epic looks blocked or wrong scope, mark it `status:"failed"` with a clear reason in progress.txt and continue to the next iteration's epic.
