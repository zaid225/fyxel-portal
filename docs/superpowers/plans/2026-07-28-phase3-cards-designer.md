# Fyxel Card & Invitation Designer — Implementation Plan (4-Tools Program, Phase 3)

**Date:** 2026-07-27 · **Program:** 4-Tools Program (Products A–D) · **This phase:** Product B, pulled ahead of Product D (Admin Template Studio) per user directive — Admin Studio does **not** exist in the repos yet, so this plan includes a **backend seed script** in place of an admin authoring UI for the 12–16 starter templates.

**Binding ground truth (read before executing any task):**
- `fyxel-portal/docs/superpowers/specs/2026-07-27-4tools-program-design.md` — repo mapping + cross-cutting invariants.
- `fyxel-portal/src/lib/schemas/program/docs.ts` — `CardDocSchema` / `TemplateDocSchema` / `ElementSchema` / `CARD_PRESETS`. **Do not redesign these types** — every task below builds on them verbatim.
- `fyxel-backend/src/db/schema.ts` lines 5782–5918 — `templates` / `projects` / `assets` / `export_records` tables (already migrated in `0075_program_4tools.sql` — **no new migration needed for Scope A**).
- `fyxel-processor/apps/processor/src/jobs/{exportPrint.ts,templateThumbnail.ts}` — Phase-0 skeletons this plan replaces with real handlers, and `packages/shared/src/schemas/toolParams.ts` (`exportPdfPrintParams`, `exportPngPrintParams`, `templateThumbnailParams` — already correct, unchanged).
- `fyxel-processor/apps/processor/src/jobs/{reportPdf.ts,valuationBulk.ts}` + `db/programRepo.ts` — the **claim-gate pattern** every export handler in this plan follows verbatim.
- `fyxel-backend/src/routes/domains/{index.ts,shared.ts,portfolios.ts}` — the **route idiom** (requireUserId → FORBIDDEN, ownership → NOT_FOUND never FORBIDDEN, zod `.strict()` manual parse, `ServiceError`/`handleServiceError` envelope, SELECT-first + `23505`-catch idempotent reuse) every new route in this plan follows verbatim.
- `fyxel-portal/src/pages/tools/domains/*` — the **hub-page / tab / poll-hook idiom** the Cards tool page follows verbatim.

---

## Architecture

```
fyxel-portal (SPA)
  src/lib/editor/                 ← NEW shared editor package (Fabric.js v6)
    units.ts                      unit-mapping module (ONE source of truth, px/mm/in @ 300 DPI)
    fonts.ts                      EDITOR_FONTS registry (incl. 3 Devanagari faces)
    useFabricCanvas.ts            StrictMode-safe canvas lifecycle hook
    commandStack.ts                undo/redo (cap 100)
    cardSerializer.ts             CardDoc <-> Fabric.Canvas (round-trip)
    guides.ts                     bleed/trim/safe-zone overlay + snap-to-guides
    exportPng.ts                  client-side watermarked PNG export (off-screen StaticCanvas)
  src/lib/cardsApi.ts             fyxel-backend /api/templates|projects|assets client
  src/pages/tools/cards/          CardsHubPage (Gallery + My Projects), CardEditorPage, dialogs, tabs
  src/pages/tools/_shipped/       + 'cards.designer' entry
  public/locales/{en-US,es-ES,hi-IN}/cards.json

fyxel-backend (Hono Worker)
  src/lib/schemas/program/docs.ts NEW — byte-identical twin of the portal's docs.ts
  src/routes/program/{shared,templates,projects,assets}.ts   NEW routes
  src/db/seeds/card-templates.ts  NEW — 12-16 hand-authored CardDoc templates, status=published
  planning/TOOLS_INVENTORY.json   + "design" category, + "cards.designer" tool row

fyxel-processor (DB-poll job lane)
  src/storage/r2.ts               EDIT — uploadFrom() gains an optional bucket override
  src/services/{cardConstants,cardFonts,cardRenderHtml}.ts   NEW — Puppeteer HTML render (twin of docs.ts/units.ts)
  src/jobs/exportPrint.ts         REPLACED — real export_pdf_print / export_png_print handlers
  src/jobs/templateThumbnail.ts   REPLACED — real template_thumbnail handler
  src/db/programRepo.ts           EDIT — + getProjectForCardExport, getTemplateForThumbnail, setTemplateThumbnail
```

**Data flow for a print export:** portal editor → `POST /api/projects/:id/export-intent` (backend: checks `checkExports`, creates `export_records` row `source='processor', progress_json={project_id}`, consumes quota, returns `{export_record_id, watermark}`) → portal calls `mediaApi.createJob({tool:'export_pdf_print'|'export_png_print', params:{export_record_id}})` on the node media API (unchanged, already wired) → fyxel-processor's DB-poll runner picks it up → handler claims the `export_records` row via `claimExportRecord` (processor's Postgres, `public.export_records`) → loads the `projects` row via `getProjectForCardExport(project_id)` → renders `CardDoc` → HTML (Puppeteer) → uploads PDF/PNG to processor's own R2 bucket → `completeExportRecord` → portal polls `GET /api/projects/:id/exports/:exportId` (backend) until `done`, then calls `mediaApi.getExportDownload` (unchanged) for the presigned URL.

**Coordinate-space contract (pins Task 6 for every later task):** the Fabric canvas is always sized to the preset's **bleed** box (`CARD_PRESETS[preset].bleedW/bleedH` px). Every `DocElement.x/y/w/h` is bleed-box-relative. The trim guide is inset from each edge by `PRINT_BLEED_MARGIN_PX = (bleedW-trimW)/2` (0 for digital presets, since bleed===trim there — crop marks and the bleed guide are skipped whenever that margin is 0). The processor's HTML renderer uses the identical convention (twin constants) so client preview and print output are pixel-identical modulo font rendering.

---

## Tech stack additions

| Concern | Choice | Repo |
|---|---|---|
| Canvas editor | `fabric` npm, v6 (ESM, ships its own types) | fyxel-portal (NEW dependency) |
| Print render | Puppeteer (already a `fyxel-processor/apps/processor` dependency — `puppeteer@^25.4.0`) | fyxel-processor (no new dep) |
| Fonts | Google Fonts CSS2 API, fetched at Puppeteer render time (network) and via `<link>` in the portal's font picker | both (no new dep) |

---

## Global constraints (bind every task below)

1. **No Trigger.dev, no pg-boss.** Every async job flows through the existing DB-poll lane (`Tool` enum in `packages/shared/src/constants/index.ts` already carries `export_pdf_print`/`export_png_print`/`template_thumbnail` — do not touch `jobs/registry.ts`, it already wires these tool ids to `exportPrint.ts`/`templateThumbnail.ts`'s exports).
2. **Copy-on-use.** Creating a project from a template deep-copies `templates.doc_json` into `projects.data_json` at creation time (`template_version` pinned). Editing a project **never** mutates the source `templates` row. Editing a published template (out of scope this phase — no Admin Studio yet) must never retroactively change existing projects.
3. **`doc_version` optimistic autosave.** Every `PUT /api/projects/:id` compares the caller's `doc_version` against the DB row; mismatch → `409 CONFLICT`. The portal's autosave hook reacts to exactly this status code with a toast + soft GET-reload (discard local diff, replace with server state) — never a silent overwrite, never a retry loop.
4. **ONE unit-mapping module.** `fyxel-portal/src/lib/editor/units.ts` is canonical for the client. `fyxel-processor/apps/processor/src/services/cardConstants.ts` is its twin (separate deployable, cannot literally share a module across three repos) — both files carry a `// TWIN FILE` header naming the other, and both are covered by a snapshot test asserting the same fixed mm values (Task 6 + Task 12).
5. **Watermark + caps are server-enforced only.** The client never decides whether to watermark — it asks `POST /api/projects/:id/export-intent` and renders exactly what it's told. `storageMb`/`projectsCap`/`exportsMonth` are all read from `getProgramLimits()` (`fyxel-backend/src/services/billing/program-limits.ts`, already implemented) — never hardcoded in a route.
6. **i18n via `t()`, 3 locales.** Every new user-visible string in the portal goes into `public/locales/{en-US,es-ES,hi-IN}/cards.json` under the `cards.*` namespace, added to all three locale files **in the same task** (verbatim English placeholder acceptable for es-ES/hi-IN per PRD-19 §6.1 — mirrored, not skipped). No string literals in JSX (PRD-19 hard rule) — `pnpm lint:i18n` (backend-owned, portal-invoked) must pass.
7. **Migrations are hand-written.** `drizzle-kit generate` is broken in `fyxel-backend` — this plan needs **zero new migrations** (Scope A tables already exist in `0075_program_4tools.sql`). If a future task discovers a genuine schema gap, the new file is `fyxel-backend/src/db/migrations/0080_<name>.sql`, hand-written, `IF NOT EXISTS` idempotent, per the `0075`/`0079` precedent — but no task in this plan currently needs one.
8. **Processor claim-gate MUSTs** (verbatim from `reportPdf.ts`/`valuationBulk.ts`, reused unmodified by Task 12): (a) claim `export_records` via `claimExportRecord(id, ctx.userId, ctx.jobId)` — a `null` result is a hard non-retryable gate, thrown before any render spend; (b) assert `format` matches what the handler expects; (c) `progress_json` is the **only** source of the render target (`project_id`), never `ctx.params` beyond `export_record_id`; (d) `ctx.userId` is `processor.users.id` (a local uuid) — `export_records.user_id` is fyxel-backend's Clerk `sub` — the translation happens **inside** `claimExportRecord`'s `WHERE user_id = (SELECT clerk_user_id FROM processor.users WHERE id = ctx.userId)`, never re-derived ad hoc.
9. **Tests + typecheck per task**, exact commands:
   - `fyxel-backend`: `pnpm --filter fyxel-backend typecheck` (or `cd fyxel-backend && pnpm typecheck`), `cd fyxel-backend && pnpm exec vitest run <path>`.
   - `fyxel-portal`: `cd fyxel-portal && pnpm typecheck`, `cd fyxel-portal && pnpm exec vitest run <path>`.
   - `fyxel-processor`: `cd fyxel-processor/apps/processor && pnpm typecheck`, `cd fyxel-processor/apps/processor && pnpm exec vitest run <path>` (root workspace also has `pnpm -w typecheck` if a task touches `packages/shared`, which none in this plan do).

---

## Task 1 — Backend twin of the CardDoc/TemplateDoc schemas

**Files:**
- `fyxel-backend/src/lib/schemas/program/docs.ts` (NEW)
- `fyxel-backend/src/lib/schemas/program/docs.test.ts` (NEW)

**Why:** every backend route in Tasks 2–4 must validate `data_json`/`doc_json` server-side against the exact same `.strict()` shape the portal editor produces. Per the design doc, this is a **byte-identical twin** (same pattern as `lib/permissions.ts`), not a redeclaration.

**Steps:**
1. Copy `fyxel-portal/src/lib/schemas/program/docs.ts` verbatim to `fyxel-backend/src/lib/schemas/program/docs.ts`. Change only the top-of-file comment to:
   ```ts
   // Zod document schemas for the 4-tools program — BACKEND TWIN of
   // fyxel-portal/src/lib/schemas/program/docs.ts. Byte-identical below the
   // comment block (same pattern as lib/permissions.ts). If you change one,
   // change the other in the SAME PR.
   ```
   Everything below that (the `import { z } from 'zod'` line onward) must be **character-for-character identical** to the portal file — same exports: `ElementSchema`, `DocElement`, `DeckDocSchema`, `DeckDoc`, `CARD_PRESET_NAMES`, `CardPreset`, `CARD_PRESETS`, `CardDocSchema`, `CardDoc`, `TemplateDocSchema`, `TemplateDoc`.
2. Verify `fyxel-backend`'s zod is v4 (`"zod": "^4.0.14"` in `package.json`) — already confirmed compatible with the portal's zod v4 syntax used in `docs.ts` (no edits needed for cross-version compat).
3. Write `docs.test.ts`:
   ```ts
   import { describe, it, expect } from 'vitest';
   import { CardDocSchema, CARD_PRESETS, TemplateDocSchema } from './docs';

   describe('CardDocSchema (backend twin)', () => {
     it('accepts a minimal valid CardDoc', () => {
       const doc = {
         version: 1 as const,
         meta: { title: 'Test' },
         preset: 'greeting_a6' as const,
         pages: [{ id: 'p1', elements: [] }],
       };
       expect(CardDocSchema.safeParse(doc).success).toBe(true);
     });

     it('rejects an unknown top-level key (.strict())', () => {
       const doc = {
         version: 1, meta: { title: 'x' }, preset: 'business_card', pages: [],
         extra: 'nope',
       };
       expect(CardDocSchema.safeParse(doc).success).toBe(false);
     });

     it('rejects an element with a stray key', () => {
       const doc = {
         version: 1, meta: { title: 'x' }, preset: 'business_card',
         pages: [{ id: 'p1', elements: [{ id: 'e1', x: 0, y: 0, w: 10, h: 10, type: 'shape', shape: 'rect', bogus: true }] }],
       };
       expect(CardDocSchema.safeParse(doc).success).toBe(false);
     });

     it('CARD_PRESETS has exactly the 5 documented presets with bleed >= trim', () => {
       const names = Object.keys(CARD_PRESETS);
       expect(names.sort()).toEqual(['business_card', 'digital_square', 'digital_story', 'greeting_a5', 'greeting_a6'].sort());
       for (const p of Object.values(CARD_PRESETS)) {
         expect(p.bleedW).toBeGreaterThanOrEqual(p.trimW);
         expect(p.bleedH).toBeGreaterThanOrEqual(p.trimH);
       }
     });
   });

   describe('TemplateDocSchema (backend twin)', () => {
     it('rejects a card doc whose tool says ppt', () => {
       const doc = {
         version: 1, tool: 'ppt' as const,
         doc: { version: 1, meta: { title: 'x' }, preset: 'business_card', pages: [] },
         placeholders: [],
       };
       expect(TemplateDocSchema.safeParse(doc).success).toBe(false);
     });
   });
   ```

**Test:**
```
cd fyxel-backend && pnpm typecheck && pnpm exec vitest run src/lib/schemas/program/docs.test.ts
```
Expected: 0 typecheck errors, 4/4 tests pass.

---

## Task 2 — `fyxel-backend/src/routes/program/shared.ts` + `/api/templates`

**Files:**
- `fyxel-backend/src/routes/program/shared.ts` (NEW)
- `fyxel-backend/src/routes/program/templates.ts` (NEW)
- `fyxel-backend/src/routes/program/templates.test.ts` (NEW)

**`shared.ts`** — mirrors `routes/domains/shared.ts` exactly, scoped to the `card`/`ppt` program:
```ts
// Shared auth/tool-resolution helpers for the 4-tools program's Cards/PPT
// route family (routes/program/templates.ts, projects.ts, assets.ts).
// Mirrors routes/domains/shared.ts's requireUserId/resolveXTooId pattern —
// intentionally NOT imported from there (each route family owns its own
// tiny copy; see routes/domains/shared.ts's own doc comment for why this
// repo doesn't share these across feature dirs).
import { and, eq, isNull } from 'drizzle-orm';
import type { Bindings as AuthBindings } from '../../middleware/auth';
import type { Database } from '../../db';
import { tools } from '../../db/schema';
import { ErrorCode, ServiceError } from '../../errors/service-error';

export const CARDS_TOOL_SLUG = 'cards-designer';

export type ProgramBindings = AuthBindings;

/** Throws FORBIDDEN when no session — every route in this program requires auth. */
export function requireUserId(c: { get: (key: 'user') => { id: string } | undefined }): string {
  const userId = c.get('user')?.id;
  if (!userId) throw new ServiceError(ErrorCode.FORBIDDEN, 'auth required');
  return userId;
}

/** Resolves `tools.id` for `cards-designer` (usage_counters FK). Missing/inactive → NOT_IMPLEMENTED. */
export async function resolveCardsToolId(db: Database): Promise<string> {
  const [row] = await db
    .select({ id: tools.id })
    .from(tools)
    .where(and(eq(tools.slug, CARDS_TOOL_SLUG), isNull(tools.deleted_at)))
    .limit(1);
  if (!row) {
    throw new ServiceError(ErrorCode.NOT_IMPLEMENTED, `tool not seeded: ${CARDS_TOOL_SLUG}`);
  }
  return row.id;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}
```

**`templates.ts`** — public gallery. Mounts at `/api/templates`. `optionalClerkAuth` applied (templates are public-read; `is_pro` filtering happens client-side via the caller's plan, enforced again server-side at project-creation time in Task 3 — a free user can browse a pro template but creating a project from it is gated).

Routes:
- `GET /` — list published templates. Query: `tool` (`'card'`, default), `category?`, `occasion?` (matches `tags` array — Indian wedding sub-events `mehndi|sangeet|haldi|jaggo|reception` are tags, not categories, per the design doc's differentiator #1), `is_pro?` (`'true'|'false'|undefined`), `limit` (default 40, max 100), `cursor?` (offset int, default 0).
- `GET /:id` — single template (published only, unless `created_by === userId` — not reachable yet since there's no authoring UI, but the ownership check is future-proof and costs nothing).

```ts
// fyxel-backend/src/routes/program/templates.ts
//
//   GET /api/templates            — public gallery: published, filterable by
//                                    category/tag/is_pro, thumbnail URL resolved.
//   GET /api/templates/:id        — single template (published, or owned draft).
//
// Public (optionalClerkAuth, no requireUserId) — anonymous browsing is
// allowed; project creation (Task 3) is where auth is required.
import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';

import { optionalClerkAuth, type Variables } from '../../middleware/auth';
import { createDatabase } from '../../db';
import { templates } from '../../db/schema';
import { createStorageService } from '../../services/storage/r2';
import { handleServiceError } from '../../middleware/error-handler';
import { ErrorCode, ServiceError } from '../../errors/service-error';
import type { ProgramBindings } from './shared';
import { isUuid } from './shared';

export const templatesApp = new Hono<{ Bindings: ProgramBindings; Variables: Variables }>();
templatesApp.use('*', optionalClerkAuth);

const listQuerySchema = z.object({
  tool: z.enum(['card', 'ppt']).default('card'),
  category: z.string().max(64).optional(),
  occasion: z.string().max(64).optional(), // matches against tags[]
  is_pro: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(40),
  cursor: z.coerce.number().int().min(0).default(0),
});

interface TemplateListItem {
  id: string;
  tool: string;
  category: string;
  name: string;
  tags: string[];
  is_pro: boolean;
  thumbnail_url: string | null;
  usage_count: number;
}

function thumbnailUrl(storage: ReturnType<typeof createStorageService>, key: string | null): string | null {
  return key ? storage.getPublicUrl(key) : null;
}

templatesApp.get('/', async (c) => {
  try {
    const parsed = listQuerySchema.safeParse({
      tool: c.req.query('tool') ?? undefined,
      category: c.req.query('category') ?? undefined,
      occasion: c.req.query('occasion') ?? undefined,
      is_pro: c.req.query('is_pro') ?? undefined,
      limit: c.req.query('limit') ?? undefined,
      cursor: c.req.query('cursor') ?? undefined,
    });
    if (!parsed.success) {
      throw new ServiceError(ErrorCode.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'invalid query');
    }
    const { tool, category, occasion, is_pro, limit, cursor } = parsed.data;

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const storage = createStorageService(c.env);

    const conditions = [eq(templates.tool, tool), eq(templates.status, 'published')];
    if (category) conditions.push(eq(templates.category, category));
    if (is_pro !== undefined) conditions.push(eq(templates.is_pro, is_pro === 'true'));
    if (occasion) conditions.push(sql`${occasion} = ANY(${templates.tags})`);

    const rows = await db
      .select({
        id: templates.id,
        tool: templates.tool,
        category: templates.category,
        name: templates.name,
        tags: templates.tags,
        is_pro: templates.is_pro,
        thumbnail_r2_key: templates.thumbnail_r2_key,
        usage_count: templates.usage_count,
      })
      .from(templates)
      .where(and(...conditions))
      .orderBy(desc(templates.usage_count))
      .limit(limit)
      .offset(cursor);

    const items: TemplateListItem[] = rows.map((r) => ({
      id: r.id,
      tool: r.tool,
      category: r.category,
      name: r.name,
      tags: r.tags,
      is_pro: r.is_pro,
      thumbnail_url: thumbnailUrl(storage, r.thumbnail_r2_key),
      usage_count: r.usage_count,
    }));

    return c.json({ success: true, data: { items, next_cursor: rows.length === limit ? cursor + limit : null } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

templatesApp.get('/:id', async (c) => {
  try {
    const id = c.req.param('id');
    if (!isUuid(id)) throw new ServiceError(ErrorCode.NOT_FOUND, 'template not found');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const storage = createStorageService(c.env);
    const userId = c.get('user')?.id;

    const [row] = await db.select().from(templates).where(eq(templates.id, id)).limit(1);
    // Existence-hiding: a draft not owned by the caller is indistinguishable
    // from a missing row (mirrors routes/domains/portfolios.ts's posture).
    if (!row || (row.status !== 'published' && row.created_by !== userId)) {
      throw new ServiceError(ErrorCode.NOT_FOUND, 'template not found');
    }

    return c.json({
      success: true,
      data: {
        id: row.id,
        tool: row.tool,
        category: row.category,
        name: row.name,
        tags: row.tags,
        is_pro: row.is_pro,
        version: row.version,
        doc_json: row.doc_json,
        thumbnail_url: thumbnailUrl(storage, row.thumbnail_r2_key),
        usage_count: row.usage_count,
      },
    });
  } catch (err) {
    return handleServiceError(c, err);
  }
});
```

**Test file** (`templates.test.ts`) — model exactly on `fyxel-backend/src/routes/domains/index.test.ts`'s harness (mock `../../middleware/auth`, mock `../../db` with a chainable `selectQueue`, mock `../../services/storage/r2` to a fake `{ getPublicUrl: (k) => 'https://cdn.test/' + k }`). Cases:
1. `GET /` with no filters returns published rows only, ordered by usage_count desc, `thumbnail_url` resolved.
2. `GET /?category=wedding_suite` filters by category.
3. `GET /?occasion=mehndi` filters by tag membership.
4. `GET /?is_pro=false` filters free templates.
5. `GET /:id` on a `draft` row as an anonymous caller → 404.
6. `GET /:id` on a non-uuid id → 404 without a DB round trip (spy the db mock was never called).

**Test:**
```
cd fyxel-backend && pnpm typecheck && pnpm exec vitest run src/routes/program/templates.test.ts
```

---

## Task 3 — `/api/projects` (CRUD + doc_version autosave + copy-on-use + export-intent)

**Files:**
- `fyxel-backend/src/routes/program/projects.ts` (NEW)
- `fyxel-backend/src/routes/program/projects.test.ts` (NEW)

**Routes (all require `requireUserId`):**
- `POST /` — create. Body: `{ title?: string; from_template_id?: string }`. If `from_template_id` present: load the published template, deep-copy `doc_json` → `data_json`, set `template_id`, `template_version = templates.version`, `title = title ?? templates.name`, `preset` inherited from the doc; **increment `templates.usage_count`**. Else: create a blank `CardDoc` (`preset: 'greeting_a6'` default, one empty page). Enforces `projectsCap` (COUNT of non-deleted `card` projects for this user) BEFORE insert.
- `GET /` — list caller's non-deleted `card` projects, newest first. Query `limit` (default 40, max 100).
- `GET /:id` — single project (ownership-checked → NOT_FOUND).
- `PUT /:id` — autosave. Body: `{ data_json: unknown; doc_version: number; title?: string }`. Validates `data_json` against `CardDocSchema` (VALIDATION_ERROR on failure), then optimistic-locks on `doc_version` (CONFLICT → 409 on mismatch), else `doc_version += 1`, `updated_at = now()`. Returns the new `doc_version`.
- `DELETE /:id` — soft delete (`deleted_at = now()`).
- `POST /:id/export-intent` — Scope D's watermark decision endpoint. Body: `{ format: 'png'|'pdf'; kind: 'client'|'print'; idempotency_key: string }`. `checkExports` BEFORE any row is written; creates an `export_records` row (`source` = `kind==='client' ? 'client' : 'processor'`; for `client`, `status='done'`, `completed_at=now()`, `r2_key=null` immediately — no processor job exists for a browser-rendered PNG; for `print`, `status='queued'`, `progress_json={project_id}`); `consumeExports` on success; response `{ export_record_id, watermark: limits.watermark, reused? }`. `format==='pdf' && kind==='client'` → `VALIDATION_ERROR` (client export is PNG-only).
- `GET /:id/exports/:exportId` — poll a print export's status (ownership-checked via `export_records.user_id === userId`).

```ts
// fyxel-backend/src/routes/program/projects.ts
import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';

import { optionalClerkAuth, type Variables } from '../../middleware/auth';
import { createDatabase, type Database } from '../../db';
import { projects, templates, export_records } from '../../db/schema';
import { handleServiceError } from '../../middleware/error-handler';
import { ErrorCode, ServiceError } from '../../errors/service-error';
import { getProgramLimits } from '../../services/billing/program-limits';
import { checkExports, consumeExports } from '../../services/billing/program-quota';
import { CardDocSchema, CARD_PRESETS, type CardDoc } from '../../lib/schemas/program/docs';
import type { ProgramBindings } from './shared';
import { requireUserId, resolveCardsToolId, isUuid } from './shared';

export const projectsApp = new Hono<{ Bindings: ProgramBindings; Variables: Variables }>();
projectsApp.use('*', optionalClerkAuth);

function blankCardDoc(): CardDoc {
  return {
    version: 1,
    meta: { title: 'Untitled' },
    preset: 'greeting_a6',
    pages: [{ id: randomUUID(), elements: [] }],
  };
}

async function countActiveCardProjects(db: Database, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(projects)
    .where(and(eq(projects.user_id, userId), eq(projects.tool, 'card'), isNull(projects.deleted_at)));
  return Number(row?.total ?? 0);
}

// ---------------------------------------------------------------------------
// POST / — create (blank or copy-on-use from a template)
// ---------------------------------------------------------------------------
const createSchema = z
  .object({ title: z.string().min(1).max(120).optional(), from_template_id: z.string().uuid().optional() })
  .strict();

projectsApp.post('/', async (c) => {
  try {
    const userId = requireUserId(c);
    const parsed = createSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'invalid body');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const limits = await getProgramLimits(db, userId);

    const activeCount = await countActiveCardProjects(db, userId);
    if (limits.projectsCap !== -1 && activeCount >= limits.projectsCap) {
      throw new ServiceError(ErrorCode.QUOTA_EXCEEDED, `projects: ${activeCount} >= cap ${limits.projectsCap}`);
    }

    let dataJson: CardDoc;
    let templateId: string | null = null;
    let templateVersion: number | null = null;
    let title = parsed.data.title ?? 'Untitled';

    if (parsed.data.from_template_id) {
      const [tpl] = await db
        .select()
        .from(templates)
        .where(and(eq(templates.id, parsed.data.from_template_id), eq(templates.status, 'published')))
        .limit(1);
      if (!tpl) throw new ServiceError(ErrorCode.NOT_FOUND, 'template not found');
      if (tpl.is_pro && !limits.premiumModels) {
        // premiumModels doubles as the "pro content" gate for this program —
        // a free-plan user may browse a pro template but not copy it.
        throw new ServiceError(ErrorCode.PLAN_GATE_REQUIRED, 'this template requires a paid plan');
      }
      const docResult = CardDocSchema.safeParse(tpl.doc_json);
      if (!docResult.success) throw new ServiceError(ErrorCode.INTERNAL_ERROR, 'stored template doc failed validation');
      // Copy-on-use: deep clone via JSON round-trip so this project's doc
      // shares NO object identity with the template row — later template
      // edits (Admin Studio, future phase) can never mutate this project.
      dataJson = JSON.parse(JSON.stringify(docResult.data)) as CardDoc;
      templateId = tpl.id;
      templateVersion = tpl.version;
      title = parsed.data.title ?? tpl.name;
      await db.update(templates).set({ usage_count: sql`${templates.usage_count} + 1` }).where(eq(templates.id, tpl.id));
    } else {
      dataJson = blankCardDoc();
    }

    const [inserted] = await db
      .insert(projects)
      .values({
        user_id: userId,
        tool: 'card',
        title,
        data_json: dataJson,
        doc_version: 1,
        template_id: templateId,
        template_version: templateVersion,
      })
      .returning({ id: projects.id, doc_version: projects.doc_version });
    if (!inserted) throw new ServiceError(ErrorCode.INTERNAL_ERROR, 'project insert returned no row');

    return c.json({ success: true, data: { id: inserted.id, title, data_json: dataJson, doc_version: inserted.doc_version } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

// ---------------------------------------------------------------------------
// GET / — list
// ---------------------------------------------------------------------------
const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(40) });

projectsApp.get('/', async (c) => {
  try {
    const userId = requireUserId(c);
    const parsed = listQuerySchema.safeParse({ limit: c.req.query('limit') ?? undefined });
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, 'limit must be an integer between 1 and 100');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const rows = await db
      .select({
        id: projects.id, title: projects.title, doc_version: projects.doc_version,
        template_id: projects.template_id, thumbnail_r2_key: projects.thumbnail_r2_key,
        created_at: projects.created_at, updated_at: projects.updated_at,
      })
      .from(projects)
      .where(and(eq(projects.user_id, userId), eq(projects.tool, 'card'), isNull(projects.deleted_at)))
      .orderBy(desc(projects.updated_at))
      .limit(parsed.data.limit);

    return c.json({ success: true, data: { items: rows } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

// ---------------------------------------------------------------------------
// GET /:id
// ---------------------------------------------------------------------------
projectsApp.get('/:id', async (c) => {
  try {
    const userId = requireUserId(c);
    const id = c.req.param('id');
    if (!isUuid(id)) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const [row] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
    if (!row || row.user_id !== userId || row.deleted_at) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    return c.json({
      success: true,
      data: {
        id: row.id, title: row.title, data_json: row.data_json, doc_version: row.doc_version,
        template_id: row.template_id, created_at: row.created_at, updated_at: row.updated_at,
      },
    });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

// ---------------------------------------------------------------------------
// PUT /:id — autosave (optimistic doc_version lock)
// ---------------------------------------------------------------------------
const putSchema = z.object({ data_json: z.unknown(), doc_version: z.number().int().min(1), title: z.string().min(1).max(120).optional() }).strict();

projectsApp.put('/:id', async (c) => {
  try {
    const userId = requireUserId(c);
    const id = c.req.param('id');
    if (!isUuid(id)) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    const parsed = putSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'invalid body');

    const docResult = CardDocSchema.safeParse(parsed.data.data_json);
    if (!docResult.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, `data_json: ${docResult.error.issues[0]?.message ?? 'invalid CardDoc'}`);

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const [existing] = await db.select({ user_id: projects.user_id, deleted_at: projects.deleted_at, doc_version: projects.doc_version }).from(projects).where(eq(projects.id, id)).limit(1);
    if (!existing || existing.user_id !== userId || existing.deleted_at) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');
    if (existing.doc_version !== parsed.data.doc_version) {
      throw new ServiceError(ErrorCode.CONFLICT, `doc_version mismatch: server has ${existing.doc_version}, caller sent ${parsed.data.doc_version}`);
    }

    const [updated] = await db
      .update(projects)
      .set({
        data_json: docResult.data,
        doc_version: sql`${projects.doc_version} + 1`,
        ...(parsed.data.title ? { title: parsed.data.title } : {}),
        updated_at: new Date(),
      })
      .where(and(eq(projects.id, id), eq(projects.doc_version, parsed.data.doc_version)))
      .returning({ doc_version: projects.doc_version });
    // Lost the race between the SELECT above and this UPDATE — another
    // autosave landed in between. Surface the SAME conflict code.
    if (!updated) throw new ServiceError(ErrorCode.CONFLICT, 'doc_version mismatch (concurrent update)');

    return c.json({ success: true, data: { doc_version: updated.doc_version } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

// ---------------------------------------------------------------------------
// DELETE /:id — soft delete
// ---------------------------------------------------------------------------
projectsApp.delete('/:id', async (c) => {
  try {
    const userId = requireUserId(c);
    const id = c.req.param('id');
    if (!isUuid(id)) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const [updated] = await db
      .update(projects)
      .set({ deleted_at: new Date() })
      .where(and(eq(projects.id, id), eq(projects.user_id, userId), isNull(projects.deleted_at)))
      .returning({ id: projects.id });
    if (!updated) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    return c.json({ success: true, data: { id: updated.id } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

// ---------------------------------------------------------------------------
// POST /:id/export-intent
// ---------------------------------------------------------------------------
const exportIntentSchema = z
  .object({ format: z.enum(['png', 'pdf']), kind: z.enum(['client', 'print']), idempotency_key: z.string().min(8).max(128) })
  .strict();

async function selectExistingExport(db: Database, userId: string, idempotencyKey: string) {
  const [row] = await db
    .select({ id: export_records.id })
    .from(export_records)
    .where(and(eq(export_records.user_id, userId), eq(export_records.idempotency_key, idempotencyKey)))
    .limit(1);
  return row ?? null;
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === '23505';
}

projectsApp.post('/:id/export-intent', async (c) => {
  try {
    const userId = requireUserId(c);
    const id = c.req.param('id');
    if (!isUuid(id)) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    const parsed = exportIntentSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'invalid body');
    if (parsed.data.kind === 'client' && parsed.data.format === 'pdf') {
      throw new ServiceError(ErrorCode.VALIDATION_ERROR, 'client-side export only supports png');
    }

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const [project] = await db.select({ user_id: projects.user_id, deleted_at: projects.deleted_at }).from(projects).where(eq(projects.id, id)).limit(1);
    if (!project || project.user_id !== userId || project.deleted_at) throw new ServiceError(ErrorCode.NOT_FOUND, 'project not found');

    const existing = await selectExistingExport(db, userId, parsed.data.idempotency_key);
    if (existing) return c.json({ success: true, data: { export_record_id: existing.id, watermark: (await getProgramLimits(db, userId)).watermark, reused: true as const } });

    const limits = await getProgramLimits(db, userId);
    await checkExports(db, userId);

    let recordId: string;
    try {
      const [inserted] = await db
        .insert(export_records)
        .values({
          user_id: userId,
          project_id: id,
          format: parsed.data.format,
          watermark: limits.watermark,
          source: parsed.data.kind === 'client' ? 'client' : 'processor',
          status: parsed.data.kind === 'client' ? 'done' : 'queued',
          idempotency_key: parsed.data.idempotency_key,
          progress_json: parsed.data.kind === 'print' ? { project_id: id } : null,
          completed_at: parsed.data.kind === 'client' ? new Date() : null,
        })
        .returning({ id: export_records.id });
      if (!inserted) throw new ServiceError(ErrorCode.INTERNAL_ERROR, 'export_records insert returned no row');
      recordId = inserted.id;
    } catch (err) {
      if (isUniqueViolation(err)) {
        const raced = await selectExistingExport(db, userId, parsed.data.idempotency_key);
        if (raced) return c.json({ success: true, data: { export_record_id: raced.id, watermark: limits.watermark, reused: true as const } });
      }
      throw err;
    }

    const toolId = await resolveCardsToolId(db);
    await consumeExports(db, userId, toolId);

    return c.json({ success: true, data: { export_record_id: recordId, watermark: limits.watermark } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

// ---------------------------------------------------------------------------
// GET /:id/exports/:exportId — poll a print export's status
// ---------------------------------------------------------------------------
projectsApp.get('/:id/exports/:exportId', async (c) => {
  try {
    const userId = requireUserId(c);
    const exportId = c.req.param('exportId');
    if (!isUuid(exportId)) throw new ServiceError(ErrorCode.NOT_FOUND, 'export not found');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const [row] = await db
      .select({
        id: export_records.id, status: export_records.status, format: export_records.format,
        error: export_records.error, r2_key: export_records.r2_key, user_id: export_records.user_id,
        created_at: export_records.created_at, completed_at: export_records.completed_at,
      })
      .from(export_records)
      .where(eq(export_records.id, exportId))
      .limit(1);
    if (!row || row.user_id !== userId) throw new ServiceError(ErrorCode.NOT_FOUND, 'export not found');

    return c.json({ success: true, data: { id: row.id, status: row.status, format: row.format, error: row.error, created_at: row.created_at, completed_at: row.completed_at } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});
```

**Test file** (`projects.test.ts`) — model on `fyxel-backend/src/routes/domains/portfolios.test.ts`'s harness (mock `../../middleware/auth`, `../../db`, `../../services/billing/program-limits`, `../../services/billing/program-quota`). Cases:
1. `POST /` blank project — inserts with `data_json` matching `blankCardDoc()` shape, `doc_version:1`.
2. `POST /` with `from_template_id` — deep-copies `doc_json`, increments `templates.usage_count`, sets `template_id`/`template_version`.
3. `POST /` when `activeCount >= projectsCap` → 429 `QUOTA_EXCEEDED` (mock `getProgramLimits` to return `projectsCap: 1`, mock the count select to return `1`).
4. `POST /` from a pro template with `limits.premiumModels === false` → 403 `PLAN_GATE_REQUIRED`.
5. `PUT /:id` with matching `doc_version` → 200, returns `doc_version: existing+1`.
6. `PUT /:id` with stale `doc_version` → 409 `CONFLICT`.
7. `PUT /:id` with a `data_json` that fails `CardDocSchema` (e.g. missing `preset`) → 400 `VALIDATION_ERROR`.
8. `PUT /:id` on someone else's project → 404 `NOT_FOUND` (not 403).
9. `POST /:id/export-intent` `{kind:'client', format:'pdf'}` → 400 `VALIDATION_ERROR`.
10. `POST /:id/export-intent` `{kind:'print', format:'pdf'}` happy path — asserts `checkExports` called before insert, `consumeExports` called after, response carries `watermark` from `getProgramLimits`.
11. `POST /:id/export-intent` replay with the same `idempotency_key` → `reused:true`, no second `consumeExports` call.
12. `GET /:id/exports/:exportId` on another user's export record → 404.

**Test:**
```
cd fyxel-backend && pnpm typecheck && pnpm exec vitest run src/routes/program/projects.test.ts
```

---

## Task 4 — `/api/assets` (sign / commit)

**Files:**
- `fyxel-backend/src/routes/program/assets.ts` (NEW)
- `fyxel-backend/src/routes/program/assets.test.ts` (NEW)

**Routes (all require `requireUserId`):**
- `POST /sign` — body `{ filename: string; mime: string; bytes: number; project_id?: string }`. Validates `mime` against `['image/png','image/jpeg','image/jpg','image/webp','image/svg+xml']`, `bytes <= 10 * 1024 * 1024` (`PAYLOAD_TOO_LARGE` on violation), checks `storageMb` cap (`SUM(assets.bytes) WHERE status='committed'` + `bytes` must not exceed `limits.storageMb * 1024 * 1024`, `QUOTA_EXCEEDED` on violation). Inserts a `pending` `assets` row, then calls `createStorageService(c.env).createPresignedUploadUrl({ userId, jobId: assetId, filename, scope: 'inputs', allowedMimes: [mime], maxSize: bytes })` — reusing the **existing** `R2StorageService` presign machinery (`fyxel-backend/src/services/storage/r2.ts`, read in full during research — do not reimplement signing). Response: `{ asset_id, upload_url, key, expires_at }`.
- `POST /commit` — body `{ asset_id: string; width?: number; height?: number }`. Loads the `pending` asset row (ownership-checked → NOT_FOUND), `HEAD`s the object via the storage service's `bucket.head`-backed `exists`/size check (reuse `createStorageService(c.env).head(key)` — errors if the client never completed the PUT → `VALIDATION_ERROR`), flips `status: 'committed'`, stores `width`/`height` if provided. Response: the committed asset row **with a resolved `url`** (via `getPublicUrl`).
- `GET /` — list caller's committed assets (for the editor's "your uploads" picker). Query `project_id?`, `limit` default 60.

```ts
// fyxel-backend/src/routes/program/assets.ts
import { Hono } from 'hono';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';

import { optionalClerkAuth, type Variables } from '../../middleware/auth';
import { createDatabase, type Database } from '../../db';
import { assets } from '../../db/schema';
import { createStorageService } from '../../services/storage/r2';
import { handleServiceError } from '../../middleware/error-handler';
import { ErrorCode, ServiceError } from '../../errors/service-error';
import { getProgramLimits } from '../../services/billing/program-limits';
import type { ProgramBindings } from './shared';
import { requireUserId, isUuid } from './shared';

export const assetsApp = new Hono<{ Bindings: ProgramBindings; Variables: Variables }>();
assetsApp.use('*', optionalClerkAuth);

const ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'] as const;
const MAX_ASSET_BYTES = 10 * 1024 * 1024;

async function sumCommittedBytes(db: Database, userId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${assets.bytes}), 0)` })
    .from(assets)
    .where(and(eq(assets.user_id, userId), eq(assets.status, 'committed')));
  return Number(row?.total ?? 0);
}

const signSchema = z
  .object({
    filename: z.string().min(1).max(255),
    mime: z.enum(ALLOWED_MIMES),
    bytes: z.number().int().positive(),
    project_id: z.string().uuid().optional(),
  })
  .strict();

assetsApp.post('/sign', async (c) => {
  try {
    const userId = requireUserId(c);
    const parsed = signSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'invalid body');
    if (parsed.data.bytes > MAX_ASSET_BYTES) throw new ServiceError(ErrorCode.PAYLOAD_TOO_LARGE, `asset exceeds ${MAX_ASSET_BYTES} bytes`);

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const limits = await getProgramLimits(db, userId);
    const usedBytes = await sumCommittedBytes(db, userId);
    const capBytes = limits.storageMb === -1 ? Infinity : limits.storageMb * 1024 * 1024;
    if (usedBytes + parsed.data.bytes > capBytes) {
      throw new ServiceError(ErrorCode.QUOTA_EXCEEDED, `storage: ${usedBytes}+${parsed.data.bytes} > ${capBytes} bytes`);
    }

    const [inserted] = await db
      .insert(assets)
      .values({
        user_id: userId,
        project_id: parsed.data.project_id ?? null,
        r2_key: '', // filled in below once the storage key is minted
        mime: parsed.data.mime,
        bytes: parsed.data.bytes,
        status: 'pending',
      })
      .returning({ id: assets.id });
    if (!inserted) throw new ServiceError(ErrorCode.INTERNAL_ERROR, 'asset insert returned no row');

    const storage = createStorageService(c.env);
    const presigned = await storage.createPresignedUploadUrl({
      userId,
      jobId: inserted.id, // reuses the existing inputs/{userId}/{jobId}/<file> layout
      filename: parsed.data.filename,
      scope: 'inputs',
      allowedMimes: [parsed.data.mime],
      maxSize: parsed.data.bytes,
    });

    await db.update(assets).set({ r2_key: presigned.key }).where(eq(assets.id, inserted.id));

    return c.json({ success: true, data: { asset_id: inserted.id, upload_url: presigned.uploadUrl, key: presigned.key, expires_at: presigned.expiresAt } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

const commitSchema = z.object({ asset_id: z.string().uuid(), width: z.number().int().positive().optional(), height: z.number().int().positive().optional() }).strict();

assetsApp.post('/commit', async (c) => {
  try {
    const userId = requireUserId(c);
    const parsed = commitSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, parsed.error.issues[0]?.message ?? 'invalid body');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const [row] = await db.select().from(assets).where(eq(assets.id, parsed.data.asset_id)).limit(1);
    if (!row || row.user_id !== userId) throw new ServiceError(ErrorCode.NOT_FOUND, 'asset not found');
    if (row.status === 'committed') {
      // Idempotent re-commit (e.g. a retried request) — just return the row.
    } else {
      const storage = createStorageService(c.env);
      const head = await storage.head(row.r2_key);
      if (!head) throw new ServiceError(ErrorCode.VALIDATION_ERROR, 'upload was not completed');
      await db
        .update(assets)
        .set({ status: 'committed', ...(parsed.data.width ? { width: parsed.data.width } : {}), ...(parsed.data.height ? { height: parsed.data.height } : {}) })
        .where(eq(assets.id, row.id));
    }

    const storage = createStorageService(c.env);
    return c.json({
      success: true,
      data: { id: row.id, r2_key: row.r2_key, url: storage.getPublicUrl(row.r2_key), mime: row.mime, bytes: row.bytes, width: parsed.data.width ?? row.width, height: parsed.data.height ?? row.height },
    });
  } catch (err) {
    return handleServiceError(c, err);
  }
});

const listQuerySchema = z.object({ project_id: z.string().uuid().optional(), limit: z.coerce.number().int().min(1).max(200).default(60) });

assetsApp.get('/', async (c) => {
  try {
    const userId = requireUserId(c);
    const parsed = listQuerySchema.safeParse({ project_id: c.req.query('project_id') ?? undefined, limit: c.req.query('limit') ?? undefined });
    if (!parsed.success) throw new ServiceError(ErrorCode.VALIDATION_ERROR, 'invalid query');

    const db = createDatabase(c.env.DATABASE_URL, c.env.HYPERDRIVE);
    const storage = createStorageService(c.env);
    const conditions = [eq(assets.user_id, userId), eq(assets.status, 'committed')];
    if (parsed.data.project_id) conditions.push(eq(assets.project_id, parsed.data.project_id));

    const rows = await db.select().from(assets).where(and(...conditions)).orderBy(desc(assets.created_at)).limit(parsed.data.limit);
    return c.json({ success: true, data: { items: rows.map((r) => ({ id: r.id, r2_key: r.r2_key, url: storage.getPublicUrl(r.r2_key), mime: r.mime, bytes: r.bytes, width: r.width, height: r.height, created_at: r.created_at })) } });
  } catch (err) {
    return handleServiceError(c, err);
  }
});
```

**Note on `isUuid` unused import** — `assets.ts` doesn't route by `:id`, so drop that import from the file above (only `requireUserId` is needed). Keep this correction in mind when writing the file.

**Test file** (`assets.test.ts`), model on `templates.test.ts`'s harness, plus a fake `createStorageService` mock (`{ createPresignedUploadUrl: vi.fn(), head: vi.fn(), getPublicUrl: vi.fn((k) => 'https://cdn.test/' + k) }`). Cases:
1. `POST /sign` with an 11MB `bytes` → 413 `PAYLOAD_TOO_LARGE`.
2. `POST /sign` with a disallowed mime (e.g. `application/pdf`) → 400 (zod enum rejects before reaching the handler body).
3. `POST /sign` when `usedBytes + bytes > storageMb cap` → 429 `QUOTA_EXCEEDED`.
4. `POST /sign` happy path — asserts the inserted `assets` row starts `status:'pending'`, `r2_key` gets backfilled from the presign response.
5. `POST /commit` when `storage.head()` returns `null` (upload never completed) → 400 `VALIDATION_ERROR`.
6. `POST /commit` happy path — flips `status` to `'committed'`, response includes `url`.
7. `POST /commit` re-committing an already-committed asset → 200, no duplicate DB write (idempotent).
8. `GET /` filters to `status:'committed'` only and to the caller's `user_id`.

**Test:**
```
cd fyxel-backend && pnpm typecheck && pnpm exec vitest run src/routes/program/assets.test.ts
```

---

## Task 5 — Mount routes, register the tool in the catalog inventory

**Files:**
- `fyxel-backend/src/index.ts` (EDIT)
- `planning/TOOLS_INVENTORY.json` (EDIT — repo root)

**Steps:**
1. In `fyxel-backend/src/index.ts`, near the existing `import { domainsApp } from './routes/domains';` (line ~300) add:
   ```ts
   import { templatesApp } from './routes/program/templates';
   import { projectsApp } from './routes/program/projects';
   import { assetsApp } from './routes/program/assets';
   ```
   Near the existing `app.route('/api/domains', domainsApp);` (line ~833) add:
   ```ts
   app.route('/api/templates', templatesApp);
   app.route('/api/projects', projectsApp);
   app.route('/api/assets', assetsApp);
   ```
2. In `planning/TOOLS_INVENTORY.json`, `categories` array (currently 21 entries, list confirmed via research: `ai, code, color, css, encoding_security, file_conversion, generators, image, india, json_data, math, media, networking, pdf, seo, social_media, student, svg, text, time_date, writing`) — append a new category object, matching the exact shape of the existing `ai` category entry read during research:
   ```json
   {
     "id": "design",
     "label": "Design & Print",
     "description": "Card, invitation, and print-ready design tools — bleed/crop-mark exports, India-first wedding suites.",
     "icon": "Palette",
     "priority": 2,
     "sidebar_highlight": true
   }
   ```
3. In the `tools` array, append the Cards tool entry, mirroring `domains.valuation`'s exact field shape (read in full during research):
   ```json
   {
     "tool_id": "cards.designer",
     "slug": "cards-designer",
     "title": "Card & Invitation Designer",
     "short_description": "Design print-ready cards and invitations — Indian wedding suites, bleed/crop-mark exports, and a live template gallery.",
     "category_id": "design",
     "priority": "P1",
     "runner_key": "cards-designer",
     "client_side": false,
     "runtime": "backend_api",
     "entitlements": { "requires_auth": true },
     "flags": { "enabled": true, "coming_soon": false },
     "sub_category": "editor"
   }
   ```
4. Re-run the inventory seed so `tool_categories`/`tools` DB rows exist (needed for `resolveCardsToolId` in Task 3/4 and for the public catalog to surface the tool):
   ```
   cd fyxel-backend && pnpm db:seed:tools-inventory
   ```
   (Confirm this script name exists via `grep '"db:seed:tools-inventory"' fyxel-backend/package.json` before running — it is referenced in `src/db/seeds/tools-inventory.ts`'s own header comment as `pnpm db:seed:tools-inventory`.)
5. Run `fyxel-backend/scripts/lint-inventory-enrichment.ts` (already exists) to confirm the new tool entry doesn't fail inventory linting:
   ```
   cd fyxel-backend && pnpm exec tsx scripts/lint-inventory-enrichment.ts
   ```

**Test:**
```
cd fyxel-backend && pnpm typecheck
node -e "const d=require('./planning/TOOLS_INVENTORY.json'); const t=d.tools.find(x=>x.tool_id==='cards.designer'); if(!t) throw new Error('missing'); console.log('OK', t.slug);"
```

---

## Task 6 — Unit-mapping module + font registry

**Files:**
- `fyxel-portal/src/lib/editor/units.ts` (NEW)
- `fyxel-portal/src/lib/editor/units.test.ts` (NEW)
- `fyxel-portal/src/lib/editor/fonts.ts` (NEW)

**`units.ts`:**
```ts
// ONE unit-mapping module for the Cards/PPT editor family (px <-> mm <-> in
// @ 300 DPI). Every canvas measurement, every export, and the processor's
// Puppeteer renderer all derive from THIS math — never redeclare 25.4 or 300
// anywhere else. TWIN FILE: fyxel-processor/apps/processor/src/services/cardConstants.ts
// mirrors the constants below; a mismatch between the two is a print-fidelity bug.
//
// Coordinate-space contract: the Fabric canvas for a CardDoc page is always
// sized to CARD_PRESETS[preset].bleedW x bleedH (px). Every DocElement's
// x/y/w/h is bleed-box-relative. The trim guide sits inset from each edge by
// PRINT_BLEED_MARGIN_PX (0 for digital presets, where bleed === trim).
import { CARD_PRESETS, type CardPreset } from '@/lib/schemas/program/docs';

export const EDITOR_DPI = 300;
const MM_PER_INCH = 25.4;

/** Pixels per millimetre at EDITOR_DPI. */
export const PX_PER_MM = EDITOR_DPI / MM_PER_INCH;
/** Pixels per inch (== EDITOR_DPI, named for call-site clarity). */
export const PX_PER_IN = EDITOR_DPI;

export function pxToMm(px: number): number {
  return px / PX_PER_MM;
}
export function mmToPx(mm: number): number {
  return mm * PX_PER_MM;
}
export function pxToIn(px: number): number {
  return px / PX_PER_IN;
}
export function inToPx(inches: number): number {
  return inches * PX_PER_IN;
}

/** Standard 0.125in bleed margin per edge, in px @ 300 DPI. */
export const PRINT_BLEED_MARGIN_PX = inToPx(0.125); // 37.5

export interface PresetDimensionsMm {
  trimW: number;
  trimH: number;
  bleedW: number;
  bleedH: number;
}

/** Derives the mm dimensions for a preset from CARD_PRESETS' px table. */
export function presetDimensionsMm(preset: CardPreset): PresetDimensionsMm {
  const p = CARD_PRESETS[preset];
  return { trimW: pxToMm(p.trimW), trimH: pxToMm(p.trimH), bleedW: pxToMm(p.bleedW), bleedH: pxToMm(p.bleedH) };
}

/** Per-edge bleed margin (px) for a preset — 0 for digital presets (bleed === trim). */
export function bleedMarginPx(preset: CardPreset): number {
  const p = CARD_PRESETS[preset];
  return (p.bleedW - p.trimW) / 2;
}

/** True when a preset has a real print bleed (business_card/greeting_a5/greeting_a6). */
export function hasPrintBleed(preset: CardPreset): boolean {
  return bleedMarginPx(preset) > 0;
}
```

**`units.test.ts`** — fixed-value snapshot asserting the documented conversions (this is the "client-vs-processor" invariant made concrete — Task 12's `cardConstants.test.ts` asserts the identical numbers independently):
```ts
import { describe, it, expect } from 'vitest';
import { presetDimensionsMm, bleedMarginPx, hasPrintBleed, PRINT_BLEED_MARGIN_PX } from './units';

describe('units (px <-> mm @ 300 DPI)', () => {
  it('business_card matches the standard 3.5x2in card size', () => {
    const mm = presetDimensionsMm('business_card');
    expect(mm.trimW).toBeCloseTo(88.9, 1);
    expect(mm.trimH).toBeCloseTo(50.8, 1);
    expect(mm.bleedW).toBeCloseTo(95.25, 1);
    expect(mm.bleedH).toBeCloseTo(57.15, 1);
  });

  it('greeting_a6 matches ISO A6 (148x105mm)', () => {
    const mm = presetDimensionsMm('greeting_a6');
    expect(mm.trimW).toBeCloseTo(148.09, 1);
    expect(mm.trimH).toBeCloseTo(105.09, 1);
  });

  it('greeting_a5 matches ISO A5 (210x148mm)', () => {
    const mm = presetDimensionsMm('greeting_a5');
    expect(mm.trimW).toBeCloseTo(210.03, 1);
    expect(mm.trimH).toBeCloseTo(148.09, 1);
  });

  it('digital presets have zero bleed margin', () => {
    expect(bleedMarginPx('digital_square')).toBe(0);
    expect(bleedMarginPx('digital_story')).toBe(0);
    expect(hasPrintBleed('digital_square')).toBe(false);
  });

  it('print presets have a 37.5px (0.125in) bleed margin', () => {
    expect(bleedMarginPx('business_card')).toBeCloseTo(37.5, 1);
    expect(bleedMarginPx('greeting_a6')).toBeCloseTo(37.5, 1);
    expect(bleedMarginPx('greeting_a5')).toBeCloseTo(37.5, 1);
    expect(PRINT_BLEED_MARGIN_PX).toBeCloseTo(37.5, 1);
  });
});
```

**`fonts.ts`:**
```ts
// Font registry for the Cards editor — the font picker's source of truth
// AND the set the processor's Puppeteer renderer must load identically.
// TWIN FILE: fyxel-processor/apps/processor/src/services/cardFonts.ts.
export interface EditorFont {
  /** Human label in the font picker. */
  label: string;
  /** CSS font-family value stored on DocElement.font. */
  family: string;
  /** Google Fonts CSS2 API family spec, e.g. "Poppins:wght@400;600;700". */
  googleFontsSpec: string;
  /** True for the 3 Devanagari faces (India-first differentiator). */
  devanagari?: boolean;
}

export const EDITOR_FONTS: readonly EditorFont[] = [
  { label: 'Poppins', family: 'Poppins, sans-serif', googleFontsSpec: 'Poppins:wght@400;600;700' },
  { label: 'Playfair Display', family: '"Playfair Display", serif', googleFontsSpec: 'Playfair+Display:wght@400;700' },
  { label: 'Great Vibes', family: '"Great Vibes", cursive', googleFontsSpec: 'Great+Vibes' },
  { label: 'Montserrat', family: 'Montserrat, sans-serif', googleFontsSpec: 'Montserrat:wght@400;600;700' },
  { label: 'Noto Sans Devanagari', family: '"Noto Sans Devanagari", sans-serif', googleFontsSpec: 'Noto+Sans+Devanagari:wght@400;600;700', devanagari: true },
  { label: 'Noto Serif Devanagari', family: '"Noto Serif Devanagari", serif', googleFontsSpec: 'Noto+Serif+Devanagari:wght@400;700', devanagari: true },
  { label: 'Yatra One', family: '"Yatra One", cursive', googleFontsSpec: 'Yatra+One', devanagari: true },
];

/** Builds the combined Google Fonts CSS2 <link> href for every font in the registry (used by both the editor's live preview <head> injection and the processor's render HTML). */
export function googleFontsHref(fonts: readonly EditorFont[] = EDITOR_FONTS): string {
  const families = fonts.map((f) => `family=${f.googleFontsSpec}`).join('&');
  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}
```

**Test:**
```
cd fyxel-portal && pnpm typecheck && pnpm exec vitest run src/lib/editor/units.test.ts
```

---

## Task 7 — `useFabricCanvas` hook + command stack

**Files:**
- `fyxel-portal/package.json` (EDIT — add `"fabric": "^6.5.1"` to `dependencies`)
- `fyxel-portal/src/lib/editor/useFabricCanvas.ts` (NEW)
- `fyxel-portal/src/lib/editor/commandStack.ts` (NEW)
- `fyxel-portal/src/lib/editor/commandStack.test.ts` (NEW)

**Steps:**
1. `cd fyxel-portal && pnpm add fabric@^6.5.1`. Verify `pnpm-lock.yaml` updates and `pnpm typecheck` still passes with no import errors for `import { Canvas } from 'fabric'`.
2. `commandStack.ts` — a generic undo/redo stack, cap 100, decoupled from Fabric so it's independently testable:
   ```ts
   // fyxel-portal/src/lib/editor/commandStack.ts
   // Generic undo/redo command stack (cap 100 entries) shared by the Cards
   // (and future PPT) editors. A "command" is just a pair of pure functions —
   // the stack itself never touches the canvas; callers close over whatever
   // apply/revert means for them (Fabric object mutation, doc patch, etc).
   export interface Command {
     apply: () => void;
     revert: () => void;
     /** Optional label for debugging / a future "history" panel. */
     label?: string;
   }

   const MAX_STACK = 100;

   export class CommandStack {
     private undoStack: Command[] = [];
     private redoStack: Command[] = [];

     /** Executes `command.apply()`, pushes it onto the undo stack, and clears the redo stack (a fresh action invalidates any previously-undone redo path). */
     execute(command: Command): void {
       command.apply();
       this.undoStack.push(command);
       if (this.undoStack.length > MAX_STACK) this.undoStack.shift();
       this.redoStack = [];
     }

     undo(): boolean {
       const command = this.undoStack.pop();
       if (!command) return false;
       command.revert();
       this.redoStack.push(command);
       if (this.redoStack.length > MAX_STACK) this.redoStack.shift();
       return true;
     }

     redo(): boolean {
       const command = this.redoStack.pop();
       if (!command) return false;
       command.apply();
       this.undoStack.push(command);
       if (this.undoStack.length > MAX_STACK) this.undoStack.shift();
       return true;
     }

     canUndo(): boolean {
       return this.undoStack.length > 0;
     }
     canRedo(): boolean {
       return this.redoStack.length > 0;
     }

     /** Drops all history — called after loading a fresh document (e.g. post-409 soft reload) so "undo" can never revert into a state from before the reload. */
     clear(): void {
       this.undoStack = [];
       this.redoStack = [];
     }
   }
   ```
3. `commandStack.test.ts`:
   ```ts
   import { describe, it, expect, vi } from 'vitest';
   import { CommandStack, type Command } from './commandStack';

   function counterCommand(ref: { n: number }, delta: number): Command {
     return { apply: () => { ref.n += delta; }, revert: () => { ref.n -= delta; } };
   }

   describe('CommandStack', () => {
     it('execute applies and undo reverts', () => {
       const stack = new CommandStack();
       const ref = { n: 0 };
       stack.execute(counterCommand(ref, 5));
       expect(ref.n).toBe(5);
       expect(stack.undo()).toBe(true);
       expect(ref.n).toBe(0);
     });

     it('redo re-applies an undone command', () => {
       const stack = new CommandStack();
       const ref = { n: 0 };
       stack.execute(counterCommand(ref, 3));
       stack.undo();
       expect(stack.redo()).toBe(true);
       expect(ref.n).toBe(3);
     });

     it('a new execute() after undo clears the redo stack', () => {
       const stack = new CommandStack();
       const ref = { n: 0 };
       stack.execute(counterCommand(ref, 1));
       stack.undo();
       stack.execute(counterCommand(ref, 2));
       expect(stack.canRedo()).toBe(false);
       expect(ref.n).toBe(2);
     });

     it('undo/redo on an empty stack returns false and is a no-op', () => {
       const stack = new CommandStack();
       expect(stack.undo()).toBe(false);
       expect(stack.redo()).toBe(false);
     });

     it('caps history at 100 entries', () => {
       const stack = new CommandStack();
       const ref = { n: 0 };
       for (let i = 0; i < 150; i++) stack.execute(counterCommand(ref, 1));
       expect(ref.n).toBe(150);
       let undone = 0;
       while (stack.undo()) undone++;
       expect(undone).toBe(100); // only the last 100 are undoable
       expect(ref.n).toBe(50); // 150 - 100
     });

     it('clear() drops all history', () => {
       const stack = new CommandStack();
       const ref = { n: 0 };
       stack.execute(counterCommand(ref, 1));
       stack.clear();
       expect(stack.canUndo()).toBe(false);
       expect(stack.canRedo()).toBe(false);
     });
   });
   ```
4. `useFabricCanvas.ts` — StrictMode-safe (React 19 double-invokes effects in dev; Fabric's `Canvas` constructor binds DOM listeners and must be disposed exactly once per real mount, so the hook must tolerate mount→unmount→mount without leaking or double-initializing):
   ```ts
   // fyxel-portal/src/lib/editor/useFabricCanvas.ts
   // StrictMode-safe Fabric.js v6 canvas lifecycle. React 19 StrictMode runs
   // effect setup -> cleanup -> setup again on every mount in dev — a naive
   // `new Canvas(el)` in a bare useEffect double-inits and leaks the first
   // instance's DOM listeners. This hook guards with a ref so the SECOND
   // (real) setup call disposes any stale instance before creating a fresh
   // one, and the cleanup always disposes whatever instance IT created (not
   // a captured stale closure) via the ref.
   import { useEffect, useRef, useState } from 'react';
   import { Canvas } from 'fabric';

   export interface UseFabricCanvasOptions {
     width: number;
     height: number;
     backgroundColor?: string;
   }

   export function useFabricCanvas(
     canvasElRef: React.RefObject<HTMLCanvasElement | null>,
     options: UseFabricCanvasOptions,
   ): Canvas | null {
     const instanceRef = useRef<Canvas | null>(null);
     const [canvas, setCanvas] = useState<Canvas | null>(null);

     useEffect(() => {
       const el = canvasElRef.current;
       if (!el) return;

       // Defensive dispose — guards the StrictMode double-invoke case where a
       // stale instance from the first (throwaway) setup pass wasn't cleaned
       // up yet when this second pass starts.
       if (instanceRef.current) {
         instanceRef.current.dispose();
         instanceRef.current = null;
       }

       const fabricCanvas = new Canvas(el, {
         width: options.width,
         height: options.height,
         backgroundColor: options.backgroundColor ?? '#ffffff',
         preserveObjectStacking: true,
       });
       instanceRef.current = fabricCanvas;
       setCanvas(fabricCanvas);

       return () => {
         fabricCanvas.dispose();
         if (instanceRef.current === fabricCanvas) instanceRef.current = null;
         setCanvas(null);
       };
       // eslint-disable-next-line react-hooks/exhaustive-deps -- re-init only on true dimension/bg changes, not every render
     }, [canvasElRef, options.width, options.height, options.backgroundColor]);

     return canvas;
   }
   ```

**Test:**
```
cd fyxel-portal && pnpm typecheck && pnpm exec vitest run src/lib/editor/commandStack.test.ts
```
(`useFabricCanvas` itself is exercised indirectly by Task 8/10's component tests via `@testing-library/react` + jsdom — Fabric v6 requires a real `<canvas>` 2D context, which jsdom does not implement; Task 10's test file mocks `fabric`'s `Canvas` class per the pattern below, so `useFabricCanvas` is never unit-tested against a real canvas element in CI.)

---

## Task 8 — CardDoc ↔ Fabric serializers + bleed/trim/safe-zone guides

**Files:**
- `fyxel-portal/src/lib/editor/cardSerializer.ts` (NEW)
- `fyxel-portal/src/lib/editor/cardSerializer.test.ts` (NEW)
- `fyxel-portal/src/lib/editor/guides.ts` (NEW)

**`cardSerializer.ts`:**
```ts
// CardDoc <-> Fabric.Canvas serialization. One page of a CardDoc maps to one
// Fabric canvas instance (the editor swaps canvases when the user switches
// pages — CardDoc.pages.max is 8, small enough that keeping only the active
// page's Fabric objects live is simplest and cheapest).
//
// Coordinate contract: canvas is sized CARD_PRESETS[preset].bleedW x bleedH;
// every element's x/y/w/h is bleed-box-relative (see units.ts's header).
import { Canvas, Ellipse, FabricImage, IText, Line, Rect, Textbox, Triangle, type FabricObject } from 'fabric';
import type { CardPage, DocElement } from '@/lib/schemas/program/docs';

/** Marks every Fabric object created FROM a DocElement with its stable doc id, so canvasToDoc can round-trip without inventing new ids. */
const DOC_ID_KEY = 'fyxelDocId' as const;

function applyBase(obj: FabricObject, el: DocElement): void {
  obj.set({
    left: el.x,
    top: el.y,
    angle: el.angle ?? 0,
    opacity: el.opacity ?? 1,
    selectable: !el.locked,
    evented: !el.locked,
  });
  // Fabric v6 custom-property storage — round-tripped via canvasToDoc below.
  (obj as unknown as Record<string, unknown>)[DOC_ID_KEY] = el.id;
}

function elementFit(fabricImg: FabricImage, w: number, h: number, fit: 'cover' | 'contain' | 'fill' = 'cover'): void {
  const naturalW = fabricImg.width ?? w;
  const naturalH = fabricImg.height ?? h;
  if (fit === 'fill') {
    fabricImg.set({ scaleX: w / naturalW, scaleY: h / naturalH });
    return;
  }
  const scale = fit === 'contain' ? Math.min(w / naturalW, h / naturalH) : Math.max(w / naturalW, h / naturalH);
  fabricImg.set({ scaleX: scale, scaleY: scale, clipPath: undefined, width: naturalW, height: naturalH });
  // 'cover' visually overflows w/h — a Rect clipPath keeps it inside the
  // element's box (the same technique CSS background-size:cover implies).
  if (fit === 'cover' || fit === 'contain') {
    const clip = new Rect({ left: -w / 2, top: -h / 2, width: w / scale, height: h / scale, originX: 'left', originY: 'top' });
    fabricImg.set({ clipPath: fit === 'cover' ? clip : undefined });
  }
}

/**
 * Renders one CardPage's elements onto `canvas` (assumed empty / freshly
 * created at bleed-box dimensions). Async because image elements resolve
 * their asset URL via `resolveImageUrl` before FabricImage.fromURL loads.
 */
export async function docPageToCanvas(canvas: Canvas, page: CardPage, resolveImageUrl: (r2Key: string) => string): Promise<void> {
  canvas.clear();
  for (const el of page.elements) {
    if (el.type === 'group') continue; // groups are a v2 concern — flattened elements only for v1
    switch (el.type) {
      case 'text': {
        const textbox = new Textbox(el.text, {
          width: el.w,
          fontFamily: el.font,
          fontSize: el.size,
          fill: el.color,
          textAlign: el.align ?? 'left',
          lineHeight: el.lineHeight ?? 1.16,
          fontWeight: el.weight ?? 400,
        });
        applyBase(textbox, el);
        canvas.add(textbox);
        break;
      }
      case 'shape': {
        const common = { width: el.w, height: el.h, fill: el.fill ?? 'transparent', stroke: el.stroke, strokeWidth: el.strokeWidth ?? 0 };
        let shapeObj: FabricObject;
        if (el.shape === 'rect') shapeObj = new Rect(common);
        else if (el.shape === 'ellipse') shapeObj = new Ellipse(common);
        else if (el.shape === 'triangle') shapeObj = new Triangle(common);
        else shapeObj = new Line([el.x, el.y, el.x + el.w, el.y + el.h], { stroke: el.stroke ?? '#000000', strokeWidth: el.strokeWidth ?? 2 });
        applyBase(shapeObj, el);
        canvas.add(shapeObj);
        break;
      }
      case 'image': {
        const img = await FabricImage.fromURL(resolveImageUrl(el.r2_key), { crossOrigin: 'anonymous' });
        elementFit(img, el.w, el.h, el.fit);
        applyBase(img, el);
        canvas.add(img);
        break;
      }
      case 'chart': {
        // Charts render as a placeholder rect + label in v1 of the Cards
        // editor (chart authoring is a PPT-editor concern per docs.ts's
        // shared ElementSchema) — round-trips losslessly via DOC_ID_KEY +
        // a custom 'fyxelChartData' property so canvasToDoc never drops it.
        const placeholder = new Rect({ width: el.w, height: el.h, fill: '#f1f5f9', stroke: '#cbd5e1', strokeWidth: 1 });
        applyBase(placeholder, el);
        (placeholder as unknown as Record<string, unknown>).fyxelChartData = { chartType: el.chartType, data: el.data };
        canvas.add(placeholder);
        break;
      }
    }
  }
  canvas.requestRenderAll();
}

/** Reads `canvas`'s live objects back into a CardPage. Preserves `id` via DOC_ID_KEY for every object that was created by docPageToCanvas; newly-added objects get a fresh id from `newElementId`. */
export function canvasToDocPage(canvas: Canvas, pageId: string, newElementId: () => string): CardPage {
  const elements: DocElement[] = [];
  for (const obj of canvas.getObjects()) {
    const id = ((obj as unknown as Record<string, unknown>)[DOC_ID_KEY] as string | undefined) ?? newElementId();
    const base = { id, x: obj.left ?? 0, y: obj.top ?? 0, w: (obj.width ?? 0) * (obj.scaleX ?? 1), h: (obj.height ?? 0) * (obj.scaleY ?? 1), angle: obj.angle ?? 0, opacity: obj.opacity ?? 1, locked: obj.selectable === false };

    if (obj instanceof Textbox || obj instanceof IText) {
      elements.push({ ...base, type: 'text', text: obj.text ?? '', font: String(obj.fontFamily ?? 'Poppins, sans-serif'), size: Number(obj.fontSize ?? 16), color: String(obj.fill ?? '#000000'), align: (obj.textAlign as 'left' | 'center' | 'right') ?? 'left', lineHeight: obj.lineHeight, weight: typeof obj.fontWeight === 'number' ? obj.fontWeight : undefined });
    } else if (obj instanceof FabricImage) {
      elements.push({ ...base, type: 'image', r2_key: String((obj as unknown as Record<string, unknown>).fyxelR2Key ?? ''), fit: 'cover' });
    } else if (obj instanceof Rect && (obj as unknown as Record<string, unknown>).fyxelChartData) {
      const chartData = (obj as unknown as Record<string, unknown>).fyxelChartData as { chartType: 'bar' | 'line' | 'pie'; data: Array<{ label: string; value: number }> };
      elements.push({ ...base, type: 'chart', chartType: chartData.chartType, data: chartData.data });
    } else if (obj instanceof Line) {
      elements.push({ ...base, type: 'shape', shape: 'line', stroke: String(obj.stroke ?? '#000000'), strokeWidth: Number(obj.strokeWidth ?? 2) });
    } else if (obj instanceof Ellipse) {
      elements.push({ ...base, type: 'shape', shape: 'ellipse', fill: obj.fill ? String(obj.fill) : undefined, stroke: obj.stroke ? String(obj.stroke) : undefined, strokeWidth: obj.strokeWidth });
    } else if (obj instanceof Triangle) {
      elements.push({ ...base, type: 'shape', shape: 'triangle', fill: obj.fill ? String(obj.fill) : undefined, stroke: obj.stroke ? String(obj.stroke) : undefined, strokeWidth: obj.strokeWidth });
    } else if (obj instanceof Rect) {
      elements.push({ ...base, type: 'shape', shape: 'rect', fill: obj.fill ? String(obj.fill) : undefined, stroke: obj.stroke ? String(obj.stroke) : undefined, strokeWidth: obj.strokeWidth });
    }
    // Unrecognized Fabric object types (e.g. a guide/overlay accidentally
    // included) are silently skipped — guides.ts objects are always added
    // with `excludeFromExport: true` and canvas.getObjects() below filters
    // them via that same flag, see docPageToCanvas's guide-layer contract.
  }
  return { id: pageId, elements, bg: undefined };
}
```
`FabricImage` doesn't natively carry the source `r2_key` — when adding an image element in Task 10's toolbar (image insert flow), set `(fabricImg as any).fyxelR2Key = committedAsset.r2_key` immediately after `FabricImage.fromURL` resolves, alongside `applyBase`. Note this explicitly in Task 10.

**`cardSerializer.test.ts`** — since Fabric v6 requires a real canvas 2D context (unavailable in jsdom/vitest by default), this test uses `Canvas` from `fabric/node` is **not** an option (that's a separate build) — instead mock `fabric`'s exports with lightweight fakes that reproduce just the properties the serializer reads/writes, proving the **mapping logic** (not Fabric's own rendering) round-trips:
```ts
import { describe, it, expect, vi } from 'vitest';

// Minimal Fabric fakes — enough surface for cardSerializer.ts's mapping
// logic, not a real canvas. Fabric's actual rendering is exercised manually
// / in Playwright e2e, not vitest+jsdom (no 2D canvas context there).
class FakeObject {
  left = 0; top = 0; width = 0; height = 0; scaleX = 1; scaleY = 1; angle = 0; opacity = 1; selectable = true; evented = true;
  fill?: string; stroke?: string; strokeWidth?: number;
  set(props: Record<string, unknown>) { Object.assign(this, props); }
}
class FakeTextbox extends FakeObject {
  text: string; fontFamily = 'Poppins'; fontSize = 16; textAlign = 'left'; lineHeight = 1.16; fontWeight = 400;
  constructor(text: string, opts: Record<string, unknown>) { super(); this.text = text; this.set(opts); }
}
class FakeRect extends FakeObject { constructor(opts: Record<string, unknown>) { super(); this.set(opts); } }
class FakeCanvas {
  private objects: FakeObject[] = [];
  clear() { this.objects = []; }
  add(o: FakeObject) { this.objects.push(o); }
  getObjects() { return this.objects; }
  requestRenderAll() {}
}

vi.mock('fabric', () => ({
  Canvas: FakeCanvas,
  Textbox: FakeTextbox,
  IText: class {},
  Rect: FakeRect,
  Ellipse: class {},
  Triangle: class {},
  Line: class {},
  FabricImage: { fromURL: vi.fn() },
}));

const { docPageToCanvas, canvasToDocPage } = await import('./cardSerializer');

describe('cardSerializer round-trip', () => {
  it('a text element survives docPageToCanvas -> canvasToDocPage', async () => {
    const canvas = new (await import('fabric')).Canvas() as unknown as InstanceType<typeof FakeCanvas>;
    const page = { id: 'p1', elements: [{ id: 'e1', type: 'text' as const, x: 10, y: 20, w: 100, h: 30, text: 'Hello', font: 'Poppins', size: 18, color: '#111111' }] };
    await docPageToCanvas(canvas as any, page, () => '');
    const roundTripped = canvasToDocPage(canvas as any, 'p1', () => 'new-id');
    expect(roundTripped.elements).toHaveLength(1);
    const el = roundTripped.elements[0];
    expect(el.type).toBe('text');
    expect(el.id).toBe('e1'); // id preserved via DOC_ID_KEY
    if (el.type === 'text') {
      expect(el.text).toBe('Hello');
      expect(el.x).toBe(10);
      expect(el.y).toBe(20);
    }
  });

  it('a shape element (rect) survives round-trip with fill/stroke', async () => {
    const canvas = new (await import('fabric')).Canvas() as unknown as InstanceType<typeof FakeCanvas>;
    const page = { id: 'p1', elements: [{ id: 'e2', type: 'shape' as const, x: 0, y: 0, w: 50, h: 50, shape: 'rect' as const, fill: '#ff0000' }] };
    await docPageToCanvas(canvas as any, page, () => '');
    const roundTripped = canvasToDocPage(canvas as any, 'p1', () => 'new-id');
    expect(roundTripped.elements[0]).toMatchObject({ type: 'shape', shape: 'rect', fill: '#ff0000' });
  });

  it('unrecognized ids get a fresh id from newElementId', async () => {
    const canvas = new FakeCanvas();
    canvas.add(new FakeRect({ left: 0, top: 0, width: 10, height: 10 }));
    const roundTripped = canvasToDocPage(canvas as any, 'p1', () => 'generated-id');
    expect(roundTripped.elements[0]?.id).toBe('generated-id');
  });
});
```

**`guides.ts`** — bleed/trim/safe-zone overlay + a simple snap-to-guides threshold helper (both operate on the SAME canvas the doc elements live on, but every guide object is added with `selectable:false, evented:false, excludeFromExport:true` so it's never selectable, never exported, and `canvasToDocPage` above never sees it because Fabric's `excludeFromExport` objects are still returned by `getObjects()` — so `canvasToDocPage` must explicitly filter them):
```ts
// fyxel-portal/src/lib/editor/guides.ts
// Bleed / trim / safe-zone overlay (print-truth differentiator) + a simple
// snap-to-guides threshold check. All overlay objects are non-selectable,
// non-evented, and excluded from export — cardSerializer.ts's
// canvasToDocPage filters on `excludeFromExport` so these never leak into
// the persisted CardDoc.
import { Canvas, Line, Rect } from 'fabric';
import { CARD_PRESETS, type CardPreset } from '@/lib/schemas/program/docs';
import { bleedMarginPx, hasPrintBleed } from './units';

const GUIDE_PROPS = { selectable: false, evented: false, excludeFromExport: true, hoverCursor: 'default' } as const;

/** Adds the bleed-box border, trim-line rect, and (print presets only) a dashed safe-zone inset rect. Idempotent: removes any previously-added guide layer first via a marker property. */
export function drawPageGuides(canvas: Canvas, preset: CardPreset): void {
  clearPageGuides(canvas);
  const p = CARD_PRESETS[preset];
  const margin = bleedMarginPx(preset);

  const bleedBorder = new Rect({ left: 0, top: 0, width: p.bleedW, height: p.bleedH, fill: 'transparent', stroke: '#ef4444', strokeWidth: 1, strokeDashArray: [4, 4], ...GUIDE_PROPS });
  (bleedBorder as unknown as Record<string, unknown>).fyxelGuide = true;
  canvas.add(bleedBorder);

  if (hasPrintBleed(preset)) {
    const trimRect = new Rect({ left: margin, top: margin, width: p.trimW, height: p.trimH, fill: 'transparent', stroke: '#0ea5e9', strokeWidth: 1, ...GUIDE_PROPS });
    (trimRect as unknown as Record<string, unknown>).fyxelGuide = true;
    canvas.add(trimRect);

    const safeMargin = margin * 2; // 0.25in total inset from the bleed edge (0.125in bleed + 0.125in safe)
    const safeRect = new Rect({ left: safeMargin, top: safeMargin, width: p.bleedW - safeMargin * 2, height: p.bleedH - safeMargin * 2, fill: 'transparent', stroke: '#22c55e', strokeWidth: 1, strokeDashArray: [2, 3], ...GUIDE_PROPS });
    (safeRect as unknown as Record<string, unknown>).fyxelGuide = true;
    canvas.add(safeRect);
  }
  canvas.requestRenderAll();
}

export function clearPageGuides(canvas: Canvas): void {
  const guides = canvas.getObjects().filter((o) => (o as unknown as Record<string, unknown>).fyxelGuide === true);
  for (const g of guides) canvas.remove(g);
}

/** Snap threshold in px — an object's edge within this distance of a target snaps to it. */
export const SNAP_THRESHOLD_PX = 6;

export interface SnapTarget {
  /** 'x' for a vertical guide line, 'y' for a horizontal one. */
  axis: 'x' | 'y';
  value: number;
}

/** Returns the closest matching snap target for `value`, or null if none is within SNAP_THRESHOLD_PX. Pure function — the caller (a Fabric 'object:moving' listener, wired in Task 10) applies the snap by setting left/top. */
export function findSnap(value: number, targets: readonly number[]): number | null {
  let closest: number | null = null;
  let closestDist = SNAP_THRESHOLD_PX + 1;
  for (const t of targets) {
    const dist = Math.abs(value - t);
    if (dist < closestDist) {
      closest = t;
      closestDist = dist;
    }
  }
  return closestDist <= SNAP_THRESHOLD_PX ? closest : null;
}

/** Standard snap targets for a page: canvas edges, canvas center, and (for print presets) the trim-box edges/center. */
export function defaultSnapTargets(preset: CardPreset): { x: number[]; y: number[] } {
  const p = CARD_PRESETS[preset];
  const margin = bleedMarginPx(preset);
  const x = [0, p.bleedW / 2, p.bleedW];
  const y = [0, p.bleedH / 2, p.bleedH];
  if (hasPrintBleed(preset)) {
    x.push(margin, margin + p.trimW / 2, margin + p.trimW);
    y.push(margin, margin + p.trimH / 2, margin + p.trimH);
  }
  return { x, y };
}
```
Update `cardSerializer.ts`'s `canvasToDocPage` loop to skip guide objects: add `if ((obj as unknown as Record<string, unknown>).fyxelGuide === true) continue;` as the first line inside the `for (const obj of canvas.getObjects())` loop.

**Test:**
```
cd fyxel-portal && pnpm typecheck && pnpm exec vitest run src/lib/editor/cardSerializer.test.ts
```
Add a `guides.test.ts` covering `findSnap` (within/outside threshold, empty targets array) and `defaultSnapTargets` (digital preset has exactly 3 x-targets, print preset has 6) — straightforward pure-function tests, same file-writing convention as `units.test.ts`.

---

## Task 9 — `cardsApi.ts` client + `CardsHubPage` (gallery + my-projects) + routing + i18n

**Files:**
- `fyxel-portal/src/lib/cardsApi.ts` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardsHubPage.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardsHubShippedPage.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardsGalleryTab.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardsMyProjectsTab.tsx` (NEW)
- `fyxel-portal/src/pages/tools/_shipped/index.ts` (EDIT)
- `fyxel-portal/src/App.tsx` (EDIT)
- `fyxel-portal/public/locales/{en-US,es-ES,hi-IN}/cards.json` (NEW)
- `fyxel-portal/src/pages/tools/cards/__tests__/CardsHubPage.test.tsx` (NEW)

**`cardsApi.ts`** — envelope-aware client mirroring `domainsApi.ts`'s style exactly:
```ts
// fyxel-portal/src/lib/cardsApi.ts — Card & Invitation Designer API client
// (fyxel-backend /api/templates|projects|assets). Every route mounts under
// the STANDARD { success, data } envelope (routes/program/*.ts) — mirrors
// domainsApi.ts's unwrap-the-envelope convention, not billingApi.ts's flat one.
import { api } from './api';
import type { CardDoc } from './schemas/program/docs';

export interface TemplateListItem { id: string; tool: string; category: string; name: string; tags: string[]; is_pro: boolean; thumbnail_url: string | null; usage_count: number; }
export interface TemplateListResponse { items: TemplateListItem[]; next_cursor: number | null; }

export function listTemplates(token: string | null, args: { category?: string; occasion?: string; is_pro?: boolean; limit?: number; cursor?: number } = {}): Promise<TemplateListResponse> {
  const params = new URLSearchParams({ tool: 'card' });
  if (args.category) params.set('category', args.category);
  if (args.occasion) params.set('occasion', args.occasion);
  if (args.is_pro !== undefined) params.set('is_pro', String(args.is_pro));
  if (args.limit) params.set('limit', String(args.limit));
  if (args.cursor) params.set('cursor', String(args.cursor));
  return api.get<{ success: true; data: TemplateListResponse }>(`/api/templates?${params.toString()}`, token ? { token } : undefined).then((r) => r.data);
}

export interface TemplateDetail extends Omit<TemplateListItem, 'thumbnail_url'> { version: number; doc_json: CardDoc; thumbnail_url: string | null; }
export function getTemplate(token: string | null, id: string): Promise<TemplateDetail> {
  return api.get<{ success: true; data: TemplateDetail }>(`/api/templates/${id}`, token ? { token } : undefined).then((r) => r.data);
}

export interface ProjectSummary { id: string; title: string; doc_version: number; template_id: string | null; thumbnail_r2_key: string | null; created_at: string; updated_at: string; }
export function listProjects(token: string, limit = 40): Promise<{ items: ProjectSummary[] }> {
  return api.get<{ success: true; data: { items: ProjectSummary[] } }>(`/api/projects?limit=${limit}`, { token }).then((r) => r.data);
}

export interface ProjectDetail { id: string; title: string; data_json: CardDoc; doc_version: number; template_id: string | null; created_at: string; updated_at: string; }
export function createProject(token: string, args: { title?: string; from_template_id?: string }): Promise<ProjectDetail & { data_json: CardDoc }> {
  return api.post<{ success: true; data: ProjectDetail & { data_json: CardDoc } }>('/api/projects', args, { token }).then((r) => r.data);
}

export function getProject(token: string, id: string): Promise<ProjectDetail> {
  return api.get<{ success: true; data: ProjectDetail }>(`/api/projects/${id}`, { token }).then((r) => r.data);
}

export function saveProject(token: string, id: string, args: { data_json: CardDoc; doc_version: number; title?: string }): Promise<{ doc_version: number }> {
  return api.put<{ success: true; data: { doc_version: number } }>(`/api/projects/${id}`, args, { token }).then((r) => r.data);
}

export function deleteProject(token: string, id: string): Promise<void> {
  return api.delete<{ success: true; data: { id: string } }>(`/api/projects/${id}`, { token }).then(() => undefined);
}

export interface ExportIntentResponse { export_record_id: string; watermark: boolean; reused?: boolean; }
export function requestExportIntent(token: string, projectId: string, args: { format: 'png' | 'pdf'; kind: 'client' | 'print'; idempotency_key: string }): Promise<ExportIntentResponse> {
  return api.post<{ success: true; data: ExportIntentResponse }>(`/api/projects/${projectId}/export-intent`, args, { token }).then((r) => r.data);
}

export interface ExportStatus { id: string; status: 'queued' | 'processing' | 'done' | 'failed'; format: string; error: string | null; created_at: string; completed_at: string | null; }
export function getExportStatus(token: string, projectId: string, exportId: string): Promise<ExportStatus> {
  return api.get<{ success: true; data: ExportStatus }>(`/api/projects/${projectId}/exports/${exportId}`, { token }).then((r) => r.data);
}

export interface CommittedAsset { id: string; r2_key: string; url: string; mime: string; bytes: number; width: number | null; height: number | null; created_at: string; }
export function signAssetUpload(token: string, args: { filename: string; mime: string; bytes: number; project_id?: string }): Promise<{ asset_id: string; upload_url: string; key: string; expires_at: string }> {
  return api.post<{ success: true; data: { asset_id: string; upload_url: string; key: string; expires_at: string } }>('/api/assets/sign', args, { token }).then((r) => r.data);
}
export function commitAsset(token: string, args: { asset_id: string; width?: number; height?: number }): Promise<CommittedAsset> {
  return api.post<{ success: true; data: CommittedAsset }>('/api/assets/commit', args, { token }).then((r) => r.data);
}
export function listAssets(token: string, projectId?: string): Promise<{ items: CommittedAsset[] }> {
  const qs = projectId ? `?project_id=${projectId}` : '';
  return api.get<{ success: true; data: { items: CommittedAsset[] } }>(`/api/assets${qs}`, { token }).then((r) => r.data);
}
```

**`CardsHubPage.tsx`** — mirrors `DomainsHubPage.tsx`'s `?tab=` controlled-tabs pattern **exactly** (`useSearchParams`, `DEFAULT_TAB` normalization effect, `Tabs`/`TabsList`/`TabsTrigger`/`TabsContent`, slug chip + copy-link per PRD-19 §25). Two tabs only: `gallery` (default) and `my-projects`.
```tsx
// fyxel-portal/src/pages/tools/cards/CardsHubPage.tsx
// Card & Invitation Designer hub. Mirrors DomainsHubPage.tsx's ?tab= pattern.
// Mounted BOTH as a dedicated /tools/cards route (App.tsx) AND via
// SHIPPED_TOOL_PAGES['cards.designer'] (CardsHubShippedPage.tsx).
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { CardsGalleryTab } from './CardsGalleryTab';
import { CardsMyProjectsTab } from './CardsMyProjectsTab';

export const CARDS_TOOL_SLUG = 'cards-designer';
const CANONICAL_PATH = '/tools/cards';
const CARDS_TABS = ['gallery', 'my-projects'] as const;
type CardsTab = (typeof CARDS_TABS)[number];
const DEFAULT_TAB: CardsTab = 'gallery';

function isCardsTab(value: string | null): value is CardsTab {
  return value !== null && (CARDS_TABS as readonly string[]).includes(value);
}

export default function CardsHubPage() {
  const { t } = useTranslation('cards');
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: CardsTab = useMemo(() => (isCardsTab(rawTab) ? rawTab : DEFAULT_TAB), [rawTab]);

  useEffect(() => {
    if (rawTab === null || isCardsTab(rawTab)) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', DEFAULT_TAB);
    setSearchParams(next, { replace: true });
  }, [rawTab, searchParams, setSearchParams]);

  function handleTabChange(value: string) {
    if (!isCardsTab(value)) return;
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next);
  }

  async function copyLink() {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}${CANONICAL_PATH}`);
      toast.success(t('link_copied'));
    } catch {
      toast.error(t('link_copy_failed'));
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 md:py-14">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t('title')}</h1>
          <Badge variant="outline" className="gap-1 font-mono text-[11px]" data-testid="cards-slug-chip">
            {t('tool_slug_label')}: {CARDS_TOOL_SLUG}
          </Badge>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => void copyLink()} aria-label={t('copy_link')} title={t('copy_link')} data-testid="cards-copy-link">
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </header>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="gallery" data-testid="cards-tab-gallery">{t('tabs.gallery')}</TabsTrigger>
          <TabsTrigger value="my-projects" data-testid="cards-tab-my-projects">{t('tabs.my_projects')}</TabsTrigger>
        </TabsList>
        <TabsContent value="gallery" className="mt-4"><CardsGalleryTab /></TabsContent>
        <TabsContent value="my-projects" className="mt-4"><CardsMyProjectsTab /></TabsContent>
      </Tabs>
    </div>
  );
}
```

**`CardsGalleryTab.tsx`** — TanStack Query grid over `listTemplates`, with category/occasion filter chips (occasion chips: `mehndi, sangeet, haldi, jaggo, reception` for the wedding suite, per differentiator #1). Each card shows `thumbnail_url` (fallback to a plain colored placeholder div when `null`), `name`, a `Pro` badge when `is_pro`, and a primary button that calls `createProject(token, { from_template_id })` then `navigate('/tools/cards/editor/' + project.id)`. Anonymous users see a "Sign in to start designing" `Button asChild` linking `/login?from=/tools/cards`, mirroring `DomainsLookupTab`'s sign-in gate posture.

**`CardsMyProjectsTab.tsx`** — TanStack Query over `listProjects`, list of `title` + relative `updated_at` + `Open`/`Delete` actions (`Delete` calls `deleteProject` then invalidates the query). A "New blank card" button calls `createProject(token, {})` then navigates to the editor.

**`CardsHubShippedPage.tsx`** — verbatim structure of `DomainsHubShippedPage.tsx`:
```tsx
import type { ShippedToolPageProps } from '@/pages/tools/_shipped';
import CardsHubPage from './CardsHubPage';

export default function CardsHubShippedPage(_props: ShippedToolPageProps) {
  return <CardsHubPage />;
}
```

**`App.tsx` edits** — add BEFORE the `/tools/:category` route (same reasoning `DomainsHub` documents — reachable before the catalog seed, and ranked correctly by React Router regardless):
```tsx
const CardsHub = lazy(() => import('@/pages/tools/cards/CardsHubPage'));
const CardEditor = lazy(() => import('@/pages/tools/cards/CardEditorPage'));
```
```tsx
<Route element={<Layout><S><CardsHub /></S></Layout>} path="/tools/cards" />
<Route element={<Layout><S><CardEditor /></S></Layout>} path="/tools/cards/editor/:projectId" />
```

**`_shipped/index.ts` edit** — add one entry (alphabetical placement isn't enforced by the file's existing ordering, which is chronological by shipping batch — append near the end):
```ts
'cards.designer': lazy(() => import('@/pages/tools/cards/CardsHubShippedPage')),
```

**`cards.json`** (all three locales — `es-ES`/`hi-IN` may be verbatim English per PRD-19 §6.1, mirrored in the same PR):
```json
{
  "_meta": { "namespace": "cards", "description": "Copy for /tools/cards — the Card & Invitation Designer hub, gallery, and editor.", "task": "cards-designer-p3" },
  "title": "Card & Invitation Designer",
  "subtitle": "Design print-ready cards and invitations — Indian wedding suites, bleed guides, and crop-mark exports.",
  "tool_slug_label": "Tool",
  "copy_link": "Copy link",
  "link_copied": "Link copied",
  "link_copy_failed": "Couldn't copy the link",
  "tabs": { "gallery": "Gallery", "my_projects": "My Projects" },
  "gallery": {
    "filter_all": "All",
    "filter_wedding": "Indian Wedding",
    "filter_birthday": "Birthday & Party",
    "filter_business": "Business & Greeting",
    "occasion_mehndi": "Mehndi",
    "occasion_sangeet": "Sangeet",
    "occasion_haldi": "Haldi",
    "occasion_jaggo": "Jaggo",
    "occasion_reception": "Reception",
    "pro_badge": "Pro",
    "use_template_cta": "Use this template",
    "empty": "No templates match these filters yet.",
    "signin_title": "Sign in to start designing",
    "signin_body": "Creating a card from a template saves it to your account.",
    "signin_cta": "Sign in"
  },
  "my_projects": {
    "new_blank_cta": "New blank card",
    "open_cta": "Open",
    "delete_cta": "Delete",
    "delete_confirm_title": "Delete this project?",
    "delete_confirm_body": "This can't be undone.",
    "empty": "You haven't started a card yet.",
    "updated_at": "Updated {when}"
  },
  "editor": {
    "autosaving": "Saving…",
    "autosaved": "Saved",
    "autosave_failed": "Couldn't save — check your connection",
    "conflict_title": "This project changed elsewhere",
    "conflict_body": "We've reloaded the latest version. Your last unsaved change may be lost.",
    "undo": "Undo",
    "redo": "Redo",
    "add_text": "Add text",
    "add_image": "Add image",
    "add_shape": "Add shape",
    "font_label": "Font",
    "color_label": "Color",
    "layers_panel_title": "Layers",
    "export_cta": "Export",
    "back_to_projects": "Back to My Projects"
  },
  "export": {
    "dialog_title": "Export card",
    "format_png": "PNG (free preview)",
    "format_pdf": "PDF (print-ready)",
    "format_png_print": "PNG (print-ready)",
    "watermark_notice": "Free plan exports include a watermark — upgrade to remove it.",
    "queued": "Queued…",
    "processing": "Rendering…",
    "done": "Ready",
    "failed": "Export failed",
    "download_cta": "Download",
    "cancel_cta": "Cancel"
  }
}
```

**Test file** (`CardsHubPage.test.tsx`) — model on `fyxel-portal/src/pages/tools/domains/__tests__/DomainsHubPage.test.tsx`'s harness (React Testing Library + `MemoryRouter`, mock `useAuth`, mock `cardsApi`, mock `@tanstack/react-query`'s provider wrapper per that file's existing pattern). Cases:
1. Renders the slug chip with `cards-designer`.
2. Default tab (`no ?tab=`) renders `CardsGalleryTab`; the effect normalizes the URL to `?tab=gallery` with `replace:true`.
3. Clicking the `my-projects` trigger switches `TabsContent` and pushes `?tab=my-projects` (non-replace history entry).
4. Copy-link button calls `navigator.clipboard.writeText` with the canonical path and shows a success toast (mock `sonner`).

**Test:**
```
cd fyxel-portal && pnpm typecheck && pnpm exec vitest run src/pages/tools/cards/__tests__/CardsHubPage.test.tsx
cd fyxel-portal && node scripts/gen-i18n-types.mjs   # regenerate i18n key types after adding cards.json
```

---

## Task 10 — `CardEditorPage`: canvas surface, toolbars, layers panel, autosave

**Files:**
- `fyxel-portal/src/pages/tools/cards/CardEditorPage.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardEditorToolbar.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardLayersPanel.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/useCardAutosave.ts` (NEW)
- `fyxel-portal/src/pages/tools/cards/useCardAutosave.test.ts` (NEW)

**`useCardAutosave.ts`** — the debounced-PUT + 409 soft-reload hook (Global Constraint #3, made concrete). Pure logic, testable without a real Fabric canvas:
```ts
// fyxel-portal/src/pages/tools/cards/useCardAutosave.ts
// Debounced PUT /api/projects/:id with doc_version optimistic locking.
// 409 (ApiError.status === 409) triggers a toast + a fresh GET, replacing
// local doc/doc_version with server truth — never a silent overwrite, never
// a retry loop (mirrors api.ts's documented "one failure, not N" posture).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { getProject, saveProject } from '@/lib/cardsApi';
import type { CardDoc } from '@/lib/schemas/program/docs';

const AUTOSAVE_DEBOUNCE_MS = 1200;

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

export interface UseCardAutosaveArgs {
  token: string | null;
  projectId: string;
  /** Called after a 409 soft-reload with the fresh server doc — caller re-renders the canvas from it. */
  onServerDocReloaded: (doc: CardDoc, docVersion: number) => void;
}

export function useCardAutosave({ token, projectId, onServerDocReloaded }: UseCardAutosaveArgs) {
  const { t } = useTranslation('cards');
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const docVersionRef = useRef<number>(1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDocRef = useRef<CardDoc | null>(null);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const setDocVersion = useCallback((v: number) => { docVersionRef.current = v; }, []);

  const flush = useCallback(async () => {
    if (!token || !pendingDocRef.current) return;
    const doc = pendingDocRef.current;
    pendingDocRef.current = null;
    setStatus('saving');
    try {
      const result = await saveProject(token, projectId, { data_json: doc, doc_version: docVersionRef.current });
      docVersionRef.current = result.doc_version;
      setStatus('saved');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setStatus('conflict');
        toast.warning(t('editor.conflict_title'), { description: t('editor.conflict_body') });
        try {
          const fresh = await getProject(token, projectId);
          docVersionRef.current = fresh.doc_version;
          onServerDocReloaded(fresh.data_json, fresh.doc_version);
        } catch {
          // Reload-after-conflict itself failed — leave status at 'conflict';
          // the next user edit will re-trigger a save attempt regardless.
        }
        return;
      }
      setStatus('error');
      toast.error(t('editor.autosave_failed'));
    }
  }, [token, projectId, onServerDocReloaded, t]);

  /** Schedules a debounced save. Call on every doc-mutating command. */
  const scheduleSave = useCallback((doc: CardDoc) => {
    pendingDocRef.current = doc;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { void flush(); }, AUTOSAVE_DEBOUNCE_MS);
  }, [flush]);

  /** Forces an immediate save (e.g. on "Export" click, or page unload) — flushes any pending debounce first. */
  const saveNow = useCallback(async () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    await flush();
  }, [flush]);

  return { status, scheduleSave, saveNow, setDocVersion, currentDocVersion: () => docVersionRef.current };
}
```

**`useCardAutosave.test.ts`** — uses `vi.useFakeTimers()`:
```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { ApiError } from '@/lib/api';

const saveProject = vi.fn();
const getProject = vi.fn();
vi.mock('@/lib/cardsApi', () => ({ saveProject: (...a: unknown[]) => saveProject(...a), getProject: (...a: unknown[]) => getProject(...a) }));
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn() } }));

const { useCardAutosave } = await import('./useCardAutosave');

const DOC = { version: 1 as const, meta: { title: 'x' }, preset: 'greeting_a6' as const, pages: [] };

describe('useCardAutosave', () => {
  beforeEach(() => { vi.useFakeTimers(); saveProject.mockReset(); getProject.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('debounces scheduleSave and calls saveProject once after the delay', async () => {
    saveProject.mockResolvedValue({ doc_version: 2 });
    const onReload = vi.fn();
    const { result } = renderHook(() => useCardAutosave({ token: 't', projectId: 'p1', onServerDocReloaded: onReload }));
    act(() => { result.current.scheduleSave(DOC); result.current.scheduleSave(DOC); });
    expect(saveProject).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    expect(saveProject).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('saved');
  });

  it('on 409, reloads the project and calls onServerDocReloaded, sets status=conflict', async () => {
    saveProject.mockRejectedValue(new ApiError(409, 'CONFLICT', 'stale'));
    getProject.mockResolvedValue({ data_json: DOC, doc_version: 5, id: 'p1', title: 'x', created_at: '', updated_at: '' });
    const onReload = vi.fn();
    const { result } = renderHook(() => useCardAutosave({ token: 't', projectId: 'p1', onServerDocReloaded: onReload }));
    act(() => { result.current.scheduleSave(DOC); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    expect(onReload).toHaveBeenCalledWith(DOC, 5);
    expect(result.current.status).toBe('conflict');
  });

  it('saveNow flushes immediately without waiting for the debounce', async () => {
    saveProject.mockResolvedValue({ doc_version: 2 });
    const { result } = renderHook(() => useCardAutosave({ token: 't', projectId: 'p1', onServerDocReloaded: vi.fn() }));
    act(() => { result.current.scheduleSave(DOC); });
    await act(async () => { await result.current.saveNow(); });
    expect(saveProject).toHaveBeenCalledTimes(1);
  });

  it('a non-409 error sets status=error and does not reload', async () => {
    saveProject.mockRejectedValue(new ApiError(500, 'INTERNAL_ERROR', 'boom'));
    const onReload = vi.fn();
    const { result } = renderHook(() => useCardAutosave({ token: 't', projectId: 'p1', onServerDocReloaded: onReload }));
    act(() => { result.current.scheduleSave(DOC); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1300); });
    expect(onReload).not.toHaveBeenCalled();
    expect(result.current.status).toBe('error');
  });
});
```

**`CardEditorPage.tsx`** — the composition root. Real logic (not a stub), structured as:
1. `useParams<{ projectId: string }>()`, `useAuth()` for `getAuthToken`/`isAuthenticated`.
2. `useQuery(['card-project', projectId], () => getProject(token, projectId))` to load the initial `ProjectDetail`.
3. Local state: `activePageIndex`, `preset` (from `doc.preset`), a `<canvas>` ref sized to `CARD_PRESETS[preset].bleedW/bleedH` scaled down to fit the viewport via a CSS `transform: scale()` wrapper (Fabric canvas stays at native px resolution for export fidelity; only the DOM wrapper scales visually).
4. `const canvas = useFabricCanvas(canvasElRef, { width: preset.bleedW, height: preset.bleedH })`.
5. On `canvas` ready + doc loaded: `await docPageToCanvas(canvas, doc.pages[activePageIndex], resolveImageUrl)` then `drawPageGuides(canvas, preset)`.
6. A `commandStackRef = useRef(new CommandStack())`.
7. Wire Fabric's `canvas.on('object:modified', () => { const page = canvasToDocPage(canvas, doc.pages[activePageIndex].id, () => crypto.randomUUID()); const nextDoc = { ...doc, pages: doc.pages.map((p,i) => i===activePageIndex ? page : p) }; setDoc(nextDoc); scheduleSave(nextDoc); })` — every direct-manipulation edit (drag/resize/rotate) triggers autosave. Toolbar-driven mutations (add text/image/shape, delete, color/font change) go through `commandStack.execute({ apply: () => canvas.add(obj), revert: () => canvas.remove(obj) })` so they're undoable, and each `execute` call also re-derives the doc and calls `scheduleSave` (same pattern as the `object:modified` listener, factored into a shared `syncDocFromCanvas()` closure to avoid duplication).
8. Keyboard shortcuts: `Ctrl/Cmd+Z` → `commandStack.undo()` + re-render; `Ctrl/Cmd+Shift+Z` → `redo()`; `Delete/Backspace` on an active object → remove via a command.
9. Renders `<CardEditorToolbar>` (top bar: undo/redo buttons wired to `commandStack.canUndo()/canRedo()`, add-text/add-image/add-shape buttons, font picker from `EDITOR_FONTS`, color input, autosave status pill from `useCardAutosave().status`, "Export" button opening `CardExportDialog`), `<CardLayersPanel>` (lists `canvas.getObjects()` filtered of guides, click-to-select, drag-to-reorder via `canvas.moveTo`), and the canvas itself centered with the guide overlay always visible (guides are Fabric objects, so they render automatically once `drawPageGuides` runs).
10. Image insert flow: opens a file picker → `signAssetUpload` → `PUT` the file bytes directly to `upload_url` (raw `fetch`, matching `uploadBytesToR2`'s single-part PUT pattern from `mediaApi.ts` but against the backend's presigned URL, not the media API's) → `commitAsset` → `FabricImage.fromURL(committed.url)` → set `(img as any).fyxelR2Key = committed.r2_key` → `applyBase`-equivalent placement at a default position → `commandStack.execute(...)`.
11. `resolveImageUrl(r2Key)` — looks up the committed asset's `url` from a `Map<r2Key, url>` populated by `listAssets(token, projectId)` on mount (assets already placed in the loaded doc need their URL resolved even though the editor didn't just upload them in this session).

**`CardEditorToolbar.tsx`** — a `Toolbar` component receiving the composed callbacks (`onAddText`, `onAddImage`, `onAddShape`, `onFontChange`, `onColorChange`, `onUndo`, `onRedo`, `canUndo`, `canRedo`, `autosaveStatus`, `onOpenExport`) as props — pure presentational, using `Select` (shadcn) for the font picker populated from `EDITOR_FONTS.map(f => ({label: f.label, value: f.family}))`, `Input type="color"` for the color picker, `Button` + `lucide-react` icons (`Undo2`, `Redo2`, `Type`, `Image`, `Square`) for the actions, and a small `Badge`/`span` showing `t('editor.autosaving'|'autosaved'|'autosave_failed')` keyed off `autosaveStatus`.

**`CardLayersPanel.tsx`** — receives `objects: FabricObject[]` + `onSelect(obj)` + `onReorder(fromIndex, toIndex)` + `activeObject`; renders a simple `<ul>` of rows (icon per element type + a short label, e.g. text elements show their first ~20 chars) with `aria-selected` on the active row and a drag handle using native HTML5 drag events (`draggable`, `onDragStart`/`onDragOver`/`onDrop`) — no new dependency needed for a v1 layers list.

**Test:** Given `useFabricCanvas`'s reliance on a real `<canvas>` 2D context (unavailable in jsdom), `CardEditorPage.tsx` itself is **not** unit-tested end-to-end in this task — that coverage lives in the already-written `useCardAutosave.test.ts` (autosave logic) and `cardSerializer.test.ts` (doc↔canvas mapping logic), which together cover every piece of editor logic that doesn't require a real canvas. Note this explicitly in a comment atop `CardEditorPage.tsx`:
```tsx
// NOTE: this component is intentionally NOT covered by a vitest+jsdom
// render test — Fabric v6's Canvas requires a real <canvas> 2D context,
// which jsdom does not implement. Its logic is covered by:
//   - useCardAutosave.test.ts (autosave/409 handling)
//   - cardSerializer.test.ts (doc<->canvas mapping)
//   - commandStack.test.ts (undo/redo)
// End-to-end canvas behavior is verified manually / via Playwright e2e
// (fyxel-portal already has `pnpm test:e2e` wired — add a
// tests/e2e/cards-editor.spec.ts in a follow-up task if Playwright coverage
// is required before ship).
```

**Test:**
```
cd fyxel-portal && pnpm typecheck && pnpm exec vitest run src/pages/tools/cards/useCardAutosave.test.ts
```

---

## Task 11 — Client PNG export + export dialog

**Files:**
- `fyxel-portal/src/lib/editor/exportPng.ts` (NEW)
- `fyxel-portal/src/lib/editor/exportPng.test.ts` (NEW)
- `fyxel-portal/src/pages/tools/cards/CardExportDialog.tsx` (NEW)
- `fyxel-portal/src/pages/tools/cards/useCardExportPoll.ts` (NEW)

**`exportPng.ts`** — off-screen `StaticCanvas` render (never touches the live editing canvas), with an optional watermark overlay applied only when the backend's export-intent said so:
```ts
// fyxel-portal/src/lib/editor/exportPng.ts
// Client-side PNG export — renders a CardDoc page onto a throwaway
// StaticCanvas (never the live editing canvas), applies a watermark overlay
// when the backend export-intent said watermark:true, and returns a data
// URL. The watermark decision is NEVER made client-side beyond "render or
// don't render the overlay I was told to" — see cardsApi.ts's
// requestExportIntent, which is the actual authority.
import { StaticCanvas, IText } from 'fabric';
import type { CardDoc, CardPage } from '@/lib/schemas/program/docs';
import { CARD_PRESETS } from '@/lib/schemas/program/docs';
import { docPageToCanvas } from './cardSerializer';

export interface ExportPngOptions {
  watermark: boolean;
  /** Export scale multiplier — 1 = native bleed-box px resolution. */
  multiplier?: number;
}

const WATERMARK_TEXT = 'Made with Fyxel';

export async function exportPagePng(doc: CardDoc, page: CardPage, resolveImageUrl: (r2Key: string) => string, opts: ExportPngOptions): Promise<string> {
  const preset = CARD_PRESETS[doc.preset];
  const staticCanvas = new StaticCanvas(undefined, { width: preset.bleedW, height: preset.bleedH });
  try {
    await docPageToCanvas(staticCanvas as unknown as Parameters<typeof docPageToCanvas>[0], page, resolveImageUrl);
    if (opts.watermark) {
      const watermark = new IText(WATERMARK_TEXT, {
        left: preset.bleedW - 16,
        top: preset.bleedH - 16,
        originX: 'right',
        originY: 'bottom',
        fontSize: Math.max(14, preset.bleedW * 0.02),
        fill: 'rgba(15, 23, 42, 0.55)',
        fontFamily: 'sans-serif',
        selectable: false,
        evented: false,
      });
      staticCanvas.add(watermark);
    }
    staticCanvas.renderAll();
    return staticCanvas.toDataURL({ format: 'png', multiplier: opts.multiplier ?? 1 });
  } finally {
    staticCanvas.dispose();
  }
}
```

**`exportPng.test.ts`** — same Fabric-fake mocking strategy as `cardSerializer.test.ts`, additionally faking `StaticCanvas`/`IText`:
```ts
import { describe, it, expect, vi } from 'vitest';

const added: unknown[] = [];
class FakeStaticCanvas {
  constructor(public el: unknown, public opts: Record<string, unknown>) {}
  add(o: unknown) { added.push(o); }
  renderAll() {}
  toDataURL(opts: Record<string, unknown>) { return `data:image/png;base64,FAKE(${JSON.stringify(opts)},objects=${added.length})`; }
  dispose() {}
}
class FakeIText { constructor(public text: string, public opts: Record<string, unknown>) {} }

vi.mock('fabric', () => ({ StaticCanvas: FakeStaticCanvas, IText: FakeIText, Canvas: class {}, Textbox: class {}, Rect: class {}, Ellipse: class {}, Triangle: class {}, Line: class {}, FabricImage: { fromURL: vi.fn() } }));

const { exportPagePng } = await import('./exportPng');

const DOC = { version: 1 as const, meta: { title: 'x' }, preset: 'digital_square' as const, pages: [] };
const PAGE = { id: 'p1', elements: [] };

describe('exportPagePng', () => {
  it('does not add a watermark object when watermark:false', async () => {
    added.length = 0;
    await exportPagePng(DOC, PAGE, () => '', { watermark: false });
    expect(added).toHaveLength(0);
  });

  it('adds exactly one watermark IText when watermark:true', async () => {
    added.length = 0;
    await exportPagePng(DOC, PAGE, () => '', { watermark: true });
    expect(added).toHaveLength(1);
    expect((added[0] as FakeIText).text).toBe('Made with Fyxel');
  });

  it('returns a data URL', async () => {
    const url = await exportPagePng(DOC, PAGE, () => '', { watermark: false });
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
  });
});
```

**`useCardExportPoll.ts`** — mirrors `useExportJobPoll.ts` exactly, retargeted to `getExportStatus`/`getExportDownload`:
```ts
// fyxel-portal/src/pages/tools/cards/useCardExportPoll.ts
// Mirrors src/pages/tools/domains/useExportJobPoll.ts's poll+download shape,
// retargeted at GET /api/projects/:id/exports/:exportId.
import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getExportDownload } from '@/lib/mediaApi';
import { getExportStatus, type ExportStatus } from '@/lib/cardsApi';

const POLL_MS = 3000;
function sleep(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }

export function useCardExportPoll() {
  const { getAuthToken } = useAuth();
  const cancelledRef = useRef(false);
  useEffect(() => () => { cancelledRef.current = true; }, []);

  const poll = useCallback(async (projectId: string, exportId: string, onUpdate: (status: ExportStatus) => void): Promise<void> => {
    const token = await getAuthToken();
    if (!token) return;
    for (;;) {
      await sleep(POLL_MS);
      if (cancelledRef.current) return;
      let res: ExportStatus;
      try { res = await getExportStatus(token, projectId, exportId); } catch { continue; }
      if (cancelledRef.current) return;
      onUpdate(res);
      if (res.status === 'done' || res.status === 'failed') return;
    }
  }, [getAuthToken]);

  const download = useCallback(async (exportRecordId: string): Promise<void> => {
    const token = await getAuthToken();
    if (!token) throw new Error('not signed in');
    const dl = await getExportDownload(token, exportRecordId);
    window.open(dl.url, '_blank', 'noopener');
  }, [getAuthToken]);

  return { poll, download };
}
```

**`CardExportDialog.tsx`** — a `Dialog` (shadcn) offering three radio-style options (`png` client, `pdf` print, `png_print`), on submit:
- `png` client: `requestExportIntent(token, projectId, { format:'png', kind:'client', idempotency_key: crypto.randomUUID() })` → `exportPagePng(doc, activePage, resolveImageUrl, { watermark: intent.watermark })` → trigger a browser download via an anchor `download="card.png"` `href=dataUrl` `click()`. No polling — instant.
- `pdf`/`png_print`: `requestExportIntent(..., { kind:'print' })` → `mediaApi.createJob(token, { tool: format==='pdf'?'export_pdf_print':'export_png_print', assetIds: [], params: { export_record_id: intent.export_record_id } })` → `useCardExportPoll().poll(projectId, intent.export_record_id, setStatus)` updating a `Progress`/status text (`t('export.queued'|'processing'|'done'|'failed')`) → on `done`, show a `Download` button calling `download(intent.export_record_id)`.
- Shows `t('export.watermark_notice')` whenever `intent.watermark === true`, regardless of format.

**Test:**
```
cd fyxel-portal && pnpm typecheck && pnpm exec vitest run src/lib/editor/exportPng.test.ts
```

---

## Task 12 — Processor: real `export_pdf_print` / `export_png_print` handlers

**Files:**
- `fyxel-processor/apps/processor/src/storage/r2.ts` (EDIT — `uploadFrom` gains an optional bucket param)
- `fyxel-processor/apps/processor/src/services/cardConstants.ts` (NEW — twin of `units.ts` + `CARD_PRESETS`)
- `fyxel-processor/apps/processor/src/services/cardConstants.test.ts` (NEW)
- `fyxel-processor/apps/processor/src/services/cardFonts.ts` (NEW — twin of `fonts.ts`)
- `fyxel-processor/apps/processor/src/services/cardRenderHtml.ts` (NEW)
- `fyxel-processor/apps/processor/src/db/programRepo.ts` (EDIT — + `getProjectForCardExport`)
- `fyxel-processor/apps/processor/src/jobs/exportPrint.ts` (REPLACED)
- `fyxel-processor/apps/processor/src/jobs/exportPrint.test.ts` (NEW)

**`storage/r2.ts` edit** — extend `uploadFrom`'s signature (backward-compatible; existing callers `reportPdf.ts`/`valuationBulk.ts` are unaffected since the new param is optional and defaults to the current behavior):
```ts
export async function uploadFrom(
  localPath: string,
  key: string,
  contentType: string,
  bucket: string = BUCKET,
): Promise<{ sizeBytes: number }> {
  const { size } = await stat(localPath);
  await r2.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(localPath), ContentType: contentType, ContentLength: size }),
  );
  return { sizeBytes: size };
}
```
Add a one-line comment above the new param: `// bucket override lets template_thumbnail.ts write into fyxel-backend's FYXEL_STORAGE bucket (env.VIDEO_UPLOAD_R2_BUCKET) instead of this app's own R2_BUCKET, mirroring downloadTo's existing override.`

**`cardConstants.ts`:**
```ts
// TWIN FILE of fyxel-portal/src/lib/editor/units.ts + the CARD_PRESETS table
// in fyxel-portal/src/lib/schemas/program/docs.ts. If you change one, change
// BOTH here (separate deployables — cannot literally share a module).
export const EDITOR_DPI = 300;
const MM_PER_INCH = 25.4;
export const PX_PER_MM = EDITOR_DPI / MM_PER_INCH;

export function pxToMm(px: number): number {
  return px / PX_PER_MM;
}

export const CARD_PRESET_NAMES = ['business_card', 'greeting_a6', 'greeting_a5', 'digital_square', 'digital_story'] as const;
export type CardPreset = (typeof CARD_PRESET_NAMES)[number];

export const CARD_PRESETS: Record<CardPreset, { trimW: number; trimH: number; bleedW: number; bleedH: number }> = {
  business_card: { trimW: 1050, trimH: 600, bleedW: 1125, bleedH: 675 },
  greeting_a6: { trimW: 1748, trimH: 1240, bleedW: 1819, bleedH: 1311 },
  greeting_a5: { trimW: 2480, trimH: 1748, bleedW: 2551, bleedH: 1819 },
  digital_square: { trimW: 1080, trimH: 1080, bleedW: 1080, bleedH: 1080 },
  digital_story: { trimW: 1080, trimH: 1920, bleedW: 1080, bleedH: 1920 },
};

export function bleedMarginPx(preset: CardPreset): number {
  const p = CARD_PRESETS[preset];
  return (p.bleedW - p.trimW) / 2;
}
export function hasPrintBleed(preset: CardPreset): boolean {
  return bleedMarginPx(preset) > 0;
}
```

**`cardConstants.test.ts`** — the SAME fixed-value assertions as the portal's `units.test.ts` (proves the twin didn't drift):
```ts
import { describe, it, expect } from 'vitest';
import { CARD_PRESETS, pxToMm, bleedMarginPx } from './cardConstants';

describe('cardConstants (processor twin of portal units.ts)', () => {
  it('business_card matches 3.5x2in', () => {
    const p = CARD_PRESETS.business_card;
    expect(pxToMm(p.trimW)).toBeCloseTo(88.9, 1);
    expect(pxToMm(p.trimH)).toBeCloseTo(50.8, 1);
  });
  it('greeting_a5 matches ISO A5', () => {
    const p = CARD_PRESETS.greeting_a5;
    expect(pxToMm(p.trimW)).toBeCloseTo(210.03, 1);
    expect(pxToMm(p.trimH)).toBeCloseTo(148.09, 1);
  });
  it('digital presets have zero bleed margin', () => {
    expect(bleedMarginPx('digital_square')).toBe(0);
  });
  it('print presets have a 37.5px bleed margin', () => {
    expect(bleedMarginPx('business_card')).toBeCloseTo(37.5, 1);
  });
});
```

**`cardFonts.ts`** — twin of the portal's `fonts.ts`, same `EDITOR_FONTS` array + `googleFontsHref` (copy verbatim, header comment naming the twin).

**Lightweight `CardDoc` TS types for the processor** — add these types INSIDE `cardRenderHtml.ts` (not a separate zod-validated file: `doc_json`/`data_json` was already validated at write time by the backend's `CardDocSchema`; the processor only needs read-shape types, not re-validation, mirroring how `portfolioReportHtml.ts` treats `domain_deep_analyses.analysis` as untyped-but-shaped jsonb):
```ts
// Read-only shape mirroring fyxel-portal's docs.ts DocElement/CardDoc — NOT
// re-validated here (already validated server-side at write time by
// fyxel-backend's CardDocSchema.strict()). See portfolioReportHtml.ts's doc
// comment for the same "trust the DB, type the read shape" posture.
export interface CardTextElement { id: string; type: 'text'; x: number; y: number; w: number; h: number; angle?: number; opacity?: number; text: string; font: string; size: number; color: string; align?: 'left' | 'center' | 'right'; lineHeight?: number; weight?: number; }
export interface CardImageElement { id: string; type: 'image'; x: number; y: number; w: number; h: number; angle?: number; opacity?: number; r2_key: string; fit?: 'cover' | 'contain' | 'fill'; }
export interface CardShapeElement { id: string; type: 'shape'; x: number; y: number; w: number; h: number; angle?: number; opacity?: number; shape: 'rect' | 'ellipse' | 'line' | 'triangle'; fill?: string; stroke?: string; strokeWidth?: number; }
export type CardElement = CardTextElement | CardImageElement | CardShapeElement; // charts/groups never appear in a print export (v1 scope, matches cardSerializer.ts's editor-side placeholder-only handling)
export interface CardPage { id: string; elements: CardElement[]; bg?: string; }
export interface CardDocShape { version: 1; meta: { title: string }; preset: import('./cardConstants').CardPreset; pages: CardPage[]; }
```

**`cardRenderHtml.ts`** — the Puppeteer render target. Images are inlined as base64 data URIs (downloaded via processor's own R2 client from `env.VIDEO_UPLOAD_R2_BUCKET` — the SAME bucket fyxel-backend's `R2StorageService`/`FYXEL_STORAGE` writes card assets to, per `env.ts`'s existing doc comment). Google Fonts are loaded via a `<link>` (network fetch during render — acceptable per the design doc's "Google Fonts Indic subsets fetched at build/runtime" prerequisite note).
```ts
// fyxel-processor/apps/processor/src/services/cardRenderHtml.ts
// Renders a CardDoc's pages to self-contained HTML for Puppeteer. Images are
// inlined as base64 data URIs (downloaded from fyxel-backend's FYXEL_STORAGE
// bucket via env.VIDEO_UPLOAD_R2_BUCKET — see r2.ts's downloadTo doc
// comment) so page.setContent() never needs network access for anything
// except the Google Fonts <link> (Devanagari faces, network by design).
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadTo } from '../storage/r2.js';
import { env } from '../env.js';
import { CARD_PRESETS, bleedMarginPx, hasPrintBleed, pxToMm, type CardPreset } from './cardConstants.js';
import { googleFontsHref } from './cardFonts.js';
import type { CardDocShape, CardElement, CardPage } from './cardConstants.js';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const MIME_BY_EXT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };

async function inlineImageDataUri(r2Key: string, workDir: string): Promise<string> {
  const ext = (r2Key.split('.').pop() ?? 'png').toLowerCase();
  const localPath = join(workDir, `img-${Math.random().toString(36).slice(2)}.${ext}`);
  await downloadTo(r2Key, localPath, env.VIDEO_UPLOAD_R2_BUCKET);
  const bytes = await readFile(localPath);
  const mime = MIME_BY_EXT[ext] ?? 'application/octet-stream';
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

function elementStyle(el: CardElement): string {
  const transform = el.angle ? `transform:rotate(${el.angle}deg);` : '';
  const opacity = el.opacity !== undefined ? `opacity:${el.opacity};` : '';
  return `position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;${transform}${opacity}`;
}

async function elementHtml(el: CardElement, workDir: string): Promise<string> {
  if (el.type === 'text') {
    const weight = el.weight ?? 400;
    const lineHeight = el.lineHeight ?? 1.16;
    const align = el.align ?? 'left';
    const body = escapeHtml(el.text).replace(/\n/g, '<br/>');
    return `<div style="${elementStyle(el)}font-family:${el.font};font-size:${el.size}px;color:${el.color};text-align:${align};line-height:${lineHeight};font-weight:${weight};">${body}</div>`;
  }
  if (el.type === 'image') {
    const dataUri = await inlineImageDataUri(el.r2_key, workDir);
    const objectFit = el.fit === 'fill' ? 'fill' : (el.fit ?? 'cover');
    return `<img src="${dataUri}" style="${elementStyle(el)}object-fit:${objectFit};" />`;
  }
  // shape
  const fill = el.fill ?? 'transparent';
  const stroke = el.stroke ? `border:${el.strokeWidth ?? 1}px solid ${el.stroke};` : '';
  const radius = el.shape === 'ellipse' ? 'border-radius:50%;' : '';
  return `<div style="${elementStyle(el)}background:${fill};${stroke}${radius}"></div>`;
}

async function pageHtml(page: CardPage, preset: CardPreset, workDir: string): Promise<string> {
  const p = CARD_PRESETS[preset];
  const margin = bleedMarginPx(preset);
  const elementsHtml = (await Promise.all(page.elements.map((el) => elementHtml(el, workDir)))).join('\n');

  let cropMarks = '';
  if (hasPrintBleed(preset)) {
    const markLen = 12;
    const positions = [
      { x: margin - markLen, y: margin, w: markLen, h: 1 }, { x: margin, y: margin - markLen, w: 1, h: markLen },
      { x: p.bleedW - margin, y: margin, w: markLen, h: 1 }, { x: p.bleedW - margin, y: margin - markLen, w: 1, h: markLen },
      { x: margin - markLen, y: p.bleedH - margin, w: markLen, h: 1 }, { x: margin, y: p.bleedH - margin, w: 1, h: markLen },
      { x: p.bleedW - margin, y: p.bleedH - margin, w: markLen, h: 1 }, { x: p.bleedW - margin, y: p.bleedH - margin, w: 1, h: markLen },
    ];
    cropMarks = positions.map((m) => `<div style="position:absolute;left:${m.x}px;top:${m.y}px;width:${m.w}px;height:${m.h}px;background:#000;"></div>`).join('');
  }

  return `<div class="card-page" style="position:relative;width:${p.bleedW}px;height:${p.bleedH}px;page-break-after:always;overflow:hidden;background:#ffffff;">${elementsHtml}${cropMarks}</div>`;
}

/** Renders every page of `doc` into one self-contained HTML document for Puppeteer. */
export async function renderCardDocHtml(doc: CardDocShape, workDir: string): Promise<string> {
  const pagesHtml = (await Promise.all(doc.pages.map((page) => pageHtml(page, doc.preset, workDir)))).join('\n');
  const p = CARD_PRESETS[doc.preset];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(doc.meta.title)}</title>
<link rel="stylesheet" href="${googleFontsHref()}" />
<style>
  @page { size: ${pxToMm(p.bleedW)}mm ${pxToMm(p.bleedH)}mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #ffffff; }
</style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

/** Creates+returns a fresh temp workDir under the OS tmp root for downloaded images — callers rm(workDir,{recursive:true}) in a finally block. */
export async function makeRenderWorkDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'fyxel-card-render-'));
}
export async function cleanupRenderWorkDir(workDir: string): Promise<void> {
  await rm(workDir, { recursive: true, force: true });
}
```

**`programRepo.ts` edit** — add a card-project reader beside the existing `claimExportRecord`/`completeExportRecord`/`failExportRecord` (unchanged, reused verbatim by the new handler):
```ts
export interface CardProjectRow {
  id: string;
  data_json: unknown; // validated at write time by fyxel-backend; CardDocShape-shaped
  title: string;
}

/** Loads a `card` project row by id — used by export_pdf_print/export_png_print AFTER claimExportRecord already proved the export_records row (and thus its project_id) belongs to the caller. No further ownership check needed here (mirrors reportPdf.ts's posture for report_pdf's non-portfolio selection path — the claim gate already scoped access). */
export async function getProjectForCardExport(projectId: string): Promise<CardProjectRow | null> {
  const rows = await db.execute(sql`
    SELECT id, data_json, title FROM public.projects WHERE id = ${projectId} AND tool = 'card' AND deleted_at IS NULL;
  `);
  const row = (rows as unknown as CardProjectRow[])[0];
  return row ?? null;
}
```

**`jobs/exportPrint.ts`** (full replacement — mirrors `reportPdf.ts`'s claim → assert → load → render → upload → complete shape verbatim, split into a shared render body since PDF/PNG only differ in the final Puppeteer call):
```ts
// Tools: export_pdf_print and export_png_print — render a CardDoc project to
// a print-ready PDF or PNG. Mirrors reportPdf.ts's claim -> assert -> load ->
// render -> upload -> complete shape (MUST #2/#3 from that file's doc
// comment apply verbatim here).
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { exportPdfPrintParams, exportPngPrintParams, type ToolResult } from '@converted/shared';
import { claimExportRecord, completeExportRecord, failExportRecord, getProjectForCardExport, type ExportRecordRow } from '../db/programRepo.js';
import { setResult } from '../db/jobsRepo.js';
import { uploadFrom } from '../storage/r2.js';
import { renderCardDocHtml, makeRenderWorkDir, cleanupRenderWorkDir } from '../services/cardRenderHtml.js';
import { CARD_PRESETS, pxToMm, type CardDocShape } from '../services/cardConstants.js';
import { loadPuppeteer } from '../services/puppeteerLoader.js';
import { ValidationError } from './errors.js';
import type { HandlerContext, ToolHandler } from './types.js';

interface CardExportProgress { project_id?: string; }

async function claimAndLoadProject(exportRecordId: string, ctx: HandlerContext, expectedFormat: 'pdf' | 'png'): Promise<{ record: ExportRecordRow; doc: CardDocShape }> {
  const record = await claimExportRecord(exportRecordId, ctx.userId, ctx.jobId);
  if (!record) throw new ValidationError('export_record not found/not claimable for this user');

  if (record.format !== expectedFormat) {
    const message = `export_records.format must be '${expectedFormat}' (got '${record.format}')`;
    await failExportRecord(record.id, message);
    throw new ValidationError(message);
  }

  const progress = record.progress_json as unknown as CardExportProgress | null;
  const projectId = progress?.project_id;
  if (!projectId) {
    const message = "export_record.progress_json has no project_id to render";
    await failExportRecord(record.id, message);
    throw new ValidationError(message);
  }

  const project = await getProjectForCardExport(projectId);
  if (!project) {
    const message = `card project ${projectId} not found`;
    await failExportRecord(record.id, message);
    throw new ValidationError(message);
  }

  return { record, doc: project.data_json as CardDocShape };
}

export const exportPdfPrint: ToolHandler = async (ctx: HandlerContext): Promise<ToolResult> => {
  const params = exportPdfPrintParams.parse(ctx.params);
  const { record, doc } = await claimAndLoadProject(params.export_record_id, ctx, 'pdf');

  const workDir = await makeRenderWorkDir();
  try {
    const html = await renderCardDocHtml(doc, workDir);
    let puppeteer: typeof import('puppeteer');
    try {
      puppeteer = await loadPuppeteer();
    } catch (err) {
      const message = `puppeteer not installed on this host: ${err instanceof Error ? err.message : String(err)}`;
      await failExportRecord(record.id, message);
      throw new ValidationError(message);
    }

    const preset = CARD_PRESETS[doc.preset];
    const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const outPath = join(ctx.workDir, `${record.id}.pdf`);
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => (document as unknown as { fonts: { ready: Promise<unknown> } }).fonts.ready);
      const pdfBuffer = await page.pdf({
        width: `${pxToMm(preset.bleedW)}mm`,
        height: `${pxToMm(preset.bleedH)}mm`,
        printBackground: true,
        margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
      });
      await writeFile(outPath, pdfBuffer);
    } finally {
      await browser.close();
    }

    const r2Key = `program/exports/pdf/${record.id}.pdf`;
    await uploadFrom(outPath, r2Key, 'application/pdf');
    await completeExportRecord(record.id, r2Key);
    ctx.reportProgress({ percent: 100, outTimeSeconds: null, speed: null, fps: null, etaSeconds: null });
    await setResult(ctx.jobId, { export_record_id: record.id, r2_key: r2Key });
    return { outputs: [] };
  } finally {
    await cleanupRenderWorkDir(workDir);
  }
};

export const exportPngPrint: ToolHandler = async (ctx: HandlerContext): Promise<ToolResult> => {
  const params = exportPngPrintParams.parse(ctx.params);
  const { record, doc } = await claimAndLoadProject(params.export_record_id, ctx, 'png');

  const workDir = await makeRenderWorkDir();
  try {
    const html = await renderCardDocHtml(doc, workDir);
    let puppeteer: typeof import('puppeteer');
    try {
      puppeteer = await loadPuppeteer();
    } catch (err) {
      const message = `puppeteer not installed on this host: ${err instanceof Error ? err.message : String(err)}`;
      await failExportRecord(record.id, message);
      throw new ValidationError(message);
    }

    const preset = CARD_PRESETS[doc.preset];
    const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const outPath = join(ctx.workDir, `${record.id}.png`);
    try {
      const page = await browser.newPage({ viewport: { width: preset.bleedW, height: preset.bleedH, deviceScaleFactor: 1 } });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => (document as unknown as { fonts: { ready: Promise<unknown> } }).fonts.ready);
      // PNG export renders page 1 only — PNG is a single-image format; a
      // multi-page CardDoc's later pages are only reachable via PDF export.
      const pngBuffer = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: preset.bleedW, height: preset.bleedH } });
      await writeFile(outPath, pngBuffer);
    } finally {
      await browser.close();
    }

    const r2Key = `program/exports/png/${record.id}.png`;
    await uploadFrom(outPath, r2Key, 'image/png');
    await completeExportRecord(record.id, r2Key);
    ctx.reportProgress({ percent: 100, outTimeSeconds: null, speed: null, fps: null, etaSeconds: null });
    await setResult(ctx.jobId, { export_record_id: record.id, r2_key: r2Key });
    return { outputs: [] };
  } finally {
    await cleanupRenderWorkDir(workDir);
  }
};
```
No changes needed to `jobs/registry.ts` — it already imports `exportPdfPrint`/`exportPngPrint` by name from `./exportPrint.js` (verified during research), and this file preserves those exact export names.

**`exportPrint.test.ts`** — model directly on `reportPdf.test.ts`'s harness (mock `../db/jobsRepo.js`, `../db/programRepo.js` with `claimExportRecord`/`completeExportRecord`/`failExportRecord`/`getProjectForCardExport`, `../storage/r2.js` with `uploadFrom`/`downloadTo`, `../services/puppeteerLoader.js`). Cases (write both `exportPdfPrint` and `exportPngPrint` through the same describe blocks):
1. Claim gate: `claimExportRecord` returns `null` → throws `ValidationError`, no render spend (`loadPuppeteer` never called).
2. Format mismatch (`record.format === 'png'` but handler is `exportPdfPrint`) → `failExportRecord` called with a message, throws.
3. `progress_json` missing `project_id` → `failExportRecord` + throw.
4. `getProjectForCardExport` returns `null` → `failExportRecord` + throw.
5. Happy path (PDF): `renderCardDocHtml` invoked with the loaded doc, `puppeteer.launch` called, `page.pdf` called with `width`/`height` derived from `CARD_PRESETS`, `uploadFrom` called with `program/exports/pdf/<id>.pdf`, `completeExportRecord` called, `setResult` called.
6. Happy path (PNG): `page.screenshot` called with `clip` matching the preset's bleed box, `uploadFrom` called with `program/exports/png/<id>.png`.
7. Puppeteer unavailable (`loadPuppeteer` mock rejects) → `failExportRecord` + throw, browser never launched.
8. `workDir` cleanup (`cleanupRenderWorkDir`) is called even when the render throws mid-way (wrap the render call in a spy that throws, assert `rm` was still invoked via the mocked `cleanupRenderWorkDir`).

**Test:**
```
cd fyxel-processor/apps/processor && pnpm typecheck
cd fyxel-processor/apps/processor && pnpm exec vitest run src/services/cardConstants.test.ts src/jobs/exportPrint.test.ts
```

---

## Task 13 — Processor: real `template_thumbnail` handler

**Files:**
- `fyxel-processor/apps/processor/src/db/programRepo.ts` (EDIT — + `getTemplateForThumbnail`, `setTemplateThumbnail`)
- `fyxel-processor/apps/processor/src/jobs/templateThumbnail.ts` (REPLACED)
- `fyxel-processor/apps/processor/src/jobs/templateThumbnail.test.ts` (NEW)

**`programRepo.ts` additions:**
```ts
export interface TemplateThumbnailRow {
  id: string;
  doc_json: unknown; // CardDocShape-shaped, validated at write time
  tool: string;
}

/** Loads a template row for thumbnail rendering. Unlike export_records (user-owned, claim-gated), templates are admin/seed-owned trusted content — no per-user ownership check applies here; the caller (the seed script, Task 14) is trusted to only enqueue ids it just inserted. */
export async function getTemplateForThumbnail(templateId: string): Promise<TemplateThumbnailRow | null> {
  const rows = await db.execute(sql`
    SELECT id, doc_json, tool FROM public.templates WHERE id = ${templateId};
  `);
  const row = (rows as unknown as TemplateThumbnailRow[])[0];
  return row ?? null;
}

/** Writes back the rendered thumbnail's R2 key onto the template row. */
export async function setTemplateThumbnail(templateId: string, r2Key: string): Promise<void> {
  await db.execute(sql`
    UPDATE public.templates SET thumbnail_r2_key = ${r2Key}, updated_at = now() WHERE id = ${templateId};
  `);
}
```

**`jobs/templateThumbnail.ts`** (full replacement):
```ts
// Tool: template_thumbnail — renders a template's CardDoc to a PNG preview
// and writes the R2 key back onto templates.thumbnail_r2_key. Uploads into
// fyxel-backend's FYXEL_STORAGE bucket (env.VIDEO_UPLOAD_R2_BUCKET) — NOT
// this app's own R2_BUCKET — because the templates gallery route
// (fyxel-backend routes/program/templates.ts) resolves thumbnail_url via
// ITS OWN R2StorageService.getPublicUrl(), which only knows FYXEL_STORAGE.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { templateThumbnailParams, type ToolResult } from '@converted/shared';
import { getTemplateForThumbnail, setTemplateThumbnail } from '../db/programRepo.js';
import { setResult } from '../db/jobsRepo.js';
import { uploadFrom } from '../storage/r2.js';
import { env } from '../env.js';
import { renderCardDocHtml, makeRenderWorkDir, cleanupRenderWorkDir } from '../services/cardRenderHtml.js';
import { CARD_PRESETS, type CardDocShape } from '../services/cardConstants.js';
import { loadPuppeteer } from '../services/puppeteerLoader.js';
import { ValidationError } from './errors.js';
import type { HandlerContext, ToolHandler } from './types.js';

const THUMBNAIL_MAX_DIM = 480; // px — gallery card thumbnail size, not print resolution

export const templateThumbnail: ToolHandler = async (ctx: HandlerContext): Promise<ToolResult> => {
  const params = templateThumbnailParams.parse(ctx.params);

  const template = await getTemplateForThumbnail(params.template_id);
  if (!template) throw new ValidationError(`template ${params.template_id} not found`);
  if (template.tool !== 'card') throw new ValidationError(`template_thumbnail (card renderer) invoked for tool='${template.tool}'`);

  const doc = template.doc_json as CardDocShape;
  const preset = CARD_PRESETS[doc.preset];
  // Scale the viewport down to THUMBNAIL_MAX_DIM on the longer edge so the
  // rendered image is gallery-sized, not full print resolution.
  const scale = Math.min(1, THUMBNAIL_MAX_DIM / Math.max(preset.bleedW, preset.bleedH));
  const viewportW = Math.round(preset.bleedW * scale);
  const viewportH = Math.round(preset.bleedH * scale);

  const workDir = await makeRenderWorkDir();
  try {
    const html = await renderCardDocHtml(doc, workDir);

    let puppeteer: typeof import('puppeteer');
    try {
      puppeteer = await loadPuppeteer();
    } catch (err) {
      throw new ValidationError(`puppeteer not installed on this host: ${err instanceof Error ? err.message : String(err)}`);
    }

    const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const outPath = join(ctx.workDir, `${template.id}-thumb.png`);
    try {
      const page = await browser.newPage({ viewport: { width: preset.bleedW, height: preset.bleedH, deviceScaleFactor: scale } });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => (document as unknown as { fonts: { ready: Promise<unknown> } }).fonts.ready);
      // Only page 1 (a template thumbnail represents the whole family with
      // its primary card, matching the gallery grid's one-image-per-card UX).
      const pngBuffer = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: preset.bleedW, height: preset.bleedH } });
      await writeFile(outPath, pngBuffer);
    } finally {
      await browser.close();
    }

    const r2Key = `program/templates/${template.id}/thumbnail.png`;
    await uploadFrom(outPath, r2Key, 'image/png', env.VIDEO_UPLOAD_R2_BUCKET);
    await setTemplateThumbnail(template.id, r2Key);
    ctx.reportProgress({ percent: 100, outTimeSeconds: null, speed: null, fps: null, etaSeconds: null });
    await setResult(ctx.jobId, { template_id: template.id, r2_key: r2Key });
    return { outputs: [] };
  } finally {
    await cleanupRenderWorkDir(workDir);
  }
};
```
`viewportW`/`viewportH` are computed but Puppeteer's `page.screenshot` clip above still uses the full `preset.bleedW/bleedH` at `deviceScaleFactor: scale` — this makes the OUTPUT pixel dimensions equal `viewportW × viewportH` while the CSS layout still renders at the doc's native px coordinate space (`deviceScaleFactor` scales the rasterized output, not the CSS box model) — the correct Puppeteer idiom for "render this design smaller." Leave the unused `viewportW`/`viewportH` computation removed if the linter flags them as unused — inline the `Math.round(...)` calls directly into `deviceScaleFactor: scale` (no unused vars); the plan's job is to pick `scale`, not name the resulting pixel dims.

**`templateThumbnail.test.ts`** — same harness shape as `exportPrint.test.ts`, mocking `../db/programRepo.js` (`getTemplateForThumbnail`, `setTemplateThumbnail`), `../storage/r2.js` (`uploadFrom`), `../services/puppeteerLoader.js`. Cases:
1. Template not found → throws `ValidationError`, no render.
2. `template.tool !== 'card'` → throws before any Puppeteer work.
3. Happy path — `uploadFrom` called with the **override bucket** argument equal to `env.VIDEO_UPLOAD_R2_BUCKET` (assert the 4th call arg, not just that it was called), `setTemplateThumbnail` called with `(template.id, r2Key)`, `setResult` called.
4. Puppeteer unavailable → throws, `setTemplateThumbnail` never called.
5. `workDir` cleanup happens even on a mid-render throw.

**Test:**
```
cd fyxel-processor/apps/processor && pnpm typecheck
cd fyxel-processor/apps/processor && pnpm exec vitest run src/jobs/templateThumbnail.test.ts
```

---

## Task 14 — Starter templates: 12–16 hand-authored CardDoc seeds

**Files:**
- `fyxel-backend/src/db/seeds/card-templates.ts` (NEW)
- `fyxel-backend/package.json` (EDIT — add `"db:seed:card-templates": "tsx src/db/seeds/card-templates.ts"` to `scripts`)

**Design:** 14 templates (within the 12–16 range), each a **complete, schema-valid `CardDoc`** (not a placeholder — every template has real positioned text/shape elements using a shared per-family token palette so the code stays compact but every doc is genuinely renderable):
**4 Indian wedding suite** (`category: 'wedding_suite'`, `tags` carry the sub-event + `'indian_wedding'`), **4 birthday/party** (`category: 'birthday_party'`), **4 business/greeting** (`category: 'business_greeting'`) — 12 templates total (within the 12–16 range). Each family shares one token palette so the 12 docs stay compact but every one is a genuine, schema-valid `CardDoc` with real positioned elements — not a placeholder.

```ts
// fyxel-backend/src/db/seeds/card-templates.ts
//
// Seeds 12 starter card templates (status='published') — the Card &
// Invitation Designer's launch gallery. Run with:
//   cd fyxel-backend && pnpm db:seed:card-templates
// Idempotent: SELECT-by-name-first, INSERT only if missing (re-running after
// an edit to a template def below does NOT overwrite the existing row —
// bump the name or delete the row manually to force a re-seed, matching
// this program's copy-on-use invariant: a published template's doc must
// never silently change under projects that already copied it).
//
// Thumbnails are NOT rendered by this script — insert first, then trigger
// `template_thumbnail` jobs for the printed ids via the node media API
// (see the printed instructions at the end of main()).
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { eq, and } from 'drizzle-orm';
import { createDatabase } from '../index';
import { templates } from '../schema';
import { CardDocSchema, type CardDoc, type DocElement, type CardPreset } from '../../lib/schemas/program/docs';

const SEED_USER = 'system-seed';

interface Palette { bg: string; primary: string; accent: string; textDark: string; font: string; scriptFont: string; }
const WEDDING_PALETTE: Palette = { bg: '#FFF8F0', primary: '#B8860B', accent: '#8B0000', textDark: '#4A2511', font: 'Playfair Display, serif', scriptFont: 'Great Vibes, cursive' };
const DEVANAGARI_PALETTE: Palette = { ...WEDDING_PALETTE, font: '"Noto Serif Devanagari", serif', scriptFont: '"Yatra One", cursive' };
const PARTY_PALETTE: Palette = { bg: '#FFF0F6', primary: '#FF6F91', accent: '#845EC2', textDark: '#2C2C54', font: 'Poppins, sans-serif', scriptFont: 'Poppins, sans-serif' };
const BUSINESS_PALETTE: Palette = { bg: '#FFFFFF', primary: '#1F2937', accent: '#2563EB', textDark: '#111827', font: 'Montserrat, sans-serif', scriptFont: 'Montserrat, sans-serif' };

function el(e: Omit<DocElement, 'id'>): DocElement {
  return { id: randomUUID(), ...e } as DocElement;
}
function rect(x: number, y: number, w: number, h: number, fill: string): DocElement {
  return el({ type: 'shape', shape: 'rect', x, y, w, h, fill });
}
function line(x: number, y: number, w: number, stroke: string, strokeWidth = 2): DocElement {
  return el({ type: 'shape', shape: 'line', x, y, w, h: 1, stroke, strokeWidth });
}
function text(x: number, y: number, w: number, h: number, body: string, font: string, size: number, color: string, align: 'left' | 'center' | 'right' = 'center', weight?: number): DocElement {
  return el({ type: 'text', x, y, w, h, text: body, font, size, color, align, weight });
}

/** Standard three-block layout (kicker script line, big heading, date/venue body) — every template's page 1 uses this shape with family-specific text. */
function suiteLayout(preset: CardPreset, p: Palette, kicker: string, heading: string, subline: string, dateVenue: string): CardDoc {
  const { CARD_PRESETS } = require('../../lib/schemas/program/docs') as typeof import('../../lib/schemas/program/docs');
  const dims = CARD_PRESETS[preset];
  const w = dims.bleedW;
  const h = dims.bleedH;
  const elements: DocElement[] = [
    rect(0, 0, w, h, p.bg),
    line(w * 0.15, h * 0.18, w * 0.7, p.primary, 1.5),
    text(w * 0.1, h * 0.22, w * 0.8, h * 0.1, kicker, p.scriptFont, Math.max(22, w * 0.045), p.primary),
    text(w * 0.08, h * 0.34, w * 0.84, h * 0.18, heading, p.font, Math.max(30, w * 0.07), p.textDark, 'center', 700),
    text(w * 0.12, h * 0.56, w * 0.76, h * 0.12, subline, p.font, Math.max(14, w * 0.03), p.textDark),
    line(w * 0.3, h * 0.72, w * 0.4, p.accent, 1),
    text(w * 0.1, h * 0.76, w * 0.8, h * 0.14, dateVenue, p.font, Math.max(13, w * 0.026), p.primary),
  ];
  return { version: 1, meta: { title: heading }, preset, pages: [{ id: randomUUID(), elements }] };
}

interface TemplateDef { name: string; category: string; tags: string[]; isPro: boolean; doc: CardDoc; }

const WEDDING: TemplateDef[] = [
  { name: 'Golden Wedding Invitation', category: 'wedding_suite', tags: ['indian_wedding', 'invitation'], isPro: false,
    doc: suiteLayout('greeting_a6', WEDDING_PALETTE, 'Together with their families', '{{bride_name}} & {{groom_name}}', 'request the pleasure of your company at their wedding', '{{wedding_date}} · {{venue_name}}') },
  { name: 'Mehndi Ceremony Card', category: 'wedding_suite', tags: ['indian_wedding', 'mehndi'], isPro: false,
    doc: suiteLayout('greeting_a6', WEDDING_PALETTE, 'You are invited to the', 'Mehndi Ceremony', 'of {{bride_name}}', '{{mehndi_date}} · {{venue_name}}') },
  { name: 'Sangeet Night Invitation', category: 'wedding_suite', tags: ['indian_wedding', 'sangeet'], isPro: true,
    doc: suiteLayout('greeting_a6', WEDDING_PALETTE, 'Dance the night away at the', 'Sangeet', 'celebrating {{bride_name}} & {{groom_name}}', '{{sangeet_date}} · {{venue_name}}') },
  { name: 'Devanagari Wedding Invitation', category: 'wedding_suite', tags: ['indian_wedding', 'invitation', 'devanagari'], isPro: true,
    doc: suiteLayout('greeting_a5', DEVANAGARI_PALETTE, 'शुभ विवाह', '{{bride_name}} और {{groom_name}}', 'आपको हमारे विवाह समारोह में सादर आमंत्रित करते हैं', '{{wedding_date}} · {{venue_name}}') },
];

const PARTY: TemplateDef[] = [
  { name: "Kids Birthday Bash", category: 'birthday_party', tags: ['birthday', 'kids'], isPro: false,
    doc: suiteLayout('digital_square', PARTY_PALETTE, "It's a party!", "{{child_name}}'s Birthday", 'turning {{age}} — come celebrate!', '{{party_date}} · {{venue_name}}') },
  { name: 'Elegant Adult Birthday', category: 'birthday_party', tags: ['birthday', 'adult'], isPro: false,
    doc: suiteLayout('greeting_a6', PARTY_PALETTE, 'Join us to celebrate', '{{name}} turns {{age}}', 'an evening of food, music, and good company', '{{party_date}} · {{venue_name}}') },
  { name: 'Baby Shower Invitation', category: 'birthday_party', tags: ['baby_shower'], isPro: false,
    doc: suiteLayout('greeting_a6', PARTY_PALETTE, 'A little one is on the way', 'Baby Shower for {{parent_name}}', 'please join us to shower them with love', '{{shower_date}} · {{venue_name}}') },
  { name: 'Graduation Party', category: 'birthday_party', tags: ['graduation'], isPro: true,
    doc: suiteLayout('digital_story', PARTY_PALETTE, 'The tassel was worth the hassle', '{{graduate_name}}', 'Class of {{year}} — join the celebration', '{{party_date}} · {{venue_name}}') },
];

const BUSINESS: TemplateDef[] = [
  { name: 'Corporate Business Card', category: 'business_greeting', tags: ['business_card'], isPro: false,
    doc: suiteLayout('business_card', BUSINESS_PALETTE, '{{company_name}}', '{{full_name}}', '{{job_title}}', '{{phone}} · {{email}}') },
  { name: 'Thank You Card', category: 'business_greeting', tags: ['thank_you'], isPro: false,
    doc: suiteLayout('greeting_a6', BUSINESS_PALETTE, 'With gratitude', 'Thank You', 'for your support and partnership', '{{sender_name}}') },
  { name: 'Holiday Greeting Card', category: 'business_greeting', tags: ['holiday', 'seasonal'], isPro: false,
    doc: suiteLayout('greeting_a6', BUSINESS_PALETTE, 'Season\'s Greetings', 'Happy Holidays', 'wishing you joy and prosperity in the new year', '{{sender_name}}') },
  { name: 'Congratulations Card', category: 'business_greeting', tags: ['congratulations'], isPro: true,
    doc: suiteLayout('digital_square', BUSINESS_PALETTE, 'Well done', 'Congratulations!', 'on this well-deserved achievement', '{{sender_name}}') },
];

const ALL_TEMPLATES: TemplateDef[] = [...WEDDING, ...PARTY, ...BUSINESS];

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL not set');
  const db = createDatabase(databaseUrl);

  const insertedIds: string[] = [];
  for (const def of ALL_TEMPLATES) {
    const validated = CardDocSchema.safeParse(def.doc);
    if (!validated.success) {
      throw new Error(`template "${def.name}" failed CardDocSchema validation: ${validated.error.issues[0]?.message}`);
    }

    const [existing] = await db
      .select({ id: templates.id })
      .from(templates)
      .where(and(eq(templates.name, def.name), eq(templates.category, def.category)))
      .limit(1);
    if (existing) {
      console.log(`skip (exists): ${def.name}`);
      continue;
    }

    const [inserted] = await db
      .insert(templates)
      .values({
        tool: 'card',
        category: def.category,
        name: def.name,
        tags: def.tags,
        is_pro: def.isPro,
        status: 'published',
        version: 1,
        doc_json: validated.data,
        created_by: SEED_USER,
        published_at: new Date(),
      })
      .returning({ id: templates.id });
    if (inserted) {
      insertedIds.push(inserted.id);
      console.log(`inserted: ${def.name} -> ${inserted.id}`);
    }
  }

  if (insertedIds.length > 0) {
    console.log('\nNext step — render thumbnails for the newly inserted templates:');
    console.log('For each id below, POST to the node media API:');
    console.log('  POST ${VITE_MEDIA_API_URL}/jobs  { "tool": "template_thumbnail", "assetIds": [], "params": { "template_id": "<id>" } }');
    for (const id of insertedIds) console.log(`  - ${id}`);
  } else {
    console.log('\nNo new templates inserted — all 12 already exist.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
```

**`package.json` edit:**
```json
"db:seed:card-templates": "tsx src/db/seeds/card-templates.ts"
```

**Steps:**
1. Add the script entry, run `cd fyxel-backend && pnpm db:seed:card-templates` against a dev database with `DATABASE_URL` set.
2. Verify 12 rows land in `templates` with `status='published'`, `tool='card'`.
3. For each printed id, trigger a `template_thumbnail` job (manually via the node media API's `POST /jobs`, or by wiring a one-off script using `mediaApi`'s `createJob` shape with a service token — out of scope for this task; documented as the explicit next manual step since no admin UI exists yet to automate it).
4. Confirm `GET /api/templates` (Task 2) returns all 12 once thumbnails are rendered (`thumbnail_url` resolves once `template_thumbnail` writes back `thumbnail_r2_key`).

**Test:**
```
cd fyxel-backend && pnpm typecheck
cd fyxel-backend && pnpm exec tsx -e "
import { CardDocSchema } from './src/lib/schemas/program/docs';
// Re-import the template defs module and assert every doc validates —
// mirrors the seed script's own runtime check as a standalone CI-able test.
"
```
Add `fyxel-backend/src/db/seeds/card-templates.test.ts` asserting, without touching a real DB: import `ALL_TEMPLATES`-equivalent (refactor the file to export `ALL_TEMPLATES` for testability), assert `ALL_TEMPLATES.length === 12`, assert every `CardDocSchema.safeParse(def.doc).success === true`, assert exactly 4 templates per `category` in `['wedding_suite','birthday_party','business_greeting']`, assert exactly one template has `tags.includes('devanagari')` and its `doc.pages[0].elements` contains at least one `text` element whose `font` includes `'Devanagari'` or `'Yatra One'`.

```
cd fyxel-backend && pnpm exec vitest run src/db/seeds/card-templates.test.ts
```

---

## Execution order

Tasks 1 → 5 (backend) can run sequentially or with 2‑4 parallelized after Task 1 lands (they share no files). Task 6 (units/fonts) has no dependency on 1–5 and can start immediately in parallel. Tasks 7–8 depend on Task 6. Task 9 depends on Task 5 (routes must exist for `cardsApi.ts` to be meaningful, though the file itself typechecks without a live backend) and Task 6. Task 10 depends on 6–9. Task 11 depends on 6, 8, 10. Task 12–13 (processor) depend only on Task 1's twin schema existing conceptually (they redeclare their own twin, so no hard file dependency) but should land after Task 3 so `progress_json.project_id` and the `export-intent` contract are stable. Task 14 depends on Task 1 (backend `CardDocSchema`) and should run last, after Task 2's gallery route exists to verify against.

Recommended reviewer-gate batches: **{1}** → **{2,3,4}** (parallel) → **{5}** → **{6}** → **{7,8}** (parallel) → **{9}** → **{10}** → **{11}** → **{12,13}** (parallel, after 3) → **{14}** (last, after 1 and 2).

---

## Self-review — cross-task consistency checks

1. **CardDoc shape identical everywhere.** Task 1's backend twin, Task 9's `cardsApi.ts` import (`from './schemas/program/docs'`), Task 10's editor, and Task 12/13's processor read-shape (`CardDocShape` in `cardConstants.ts`/`cardRenderHtml.ts`) all agree on `{version, meta:{title}, preset, pages:[{id, elements, bg?}]}` and the 5-way `DocElement` discriminated union. No task introduces a divergent field name (verified: `x/y/w/h`, `r2_key`, `font`/`size`/`color` are used identically in Tasks 8, 10, 12).
2. **Coordinate space.** Task 6 pins "canvas === bleed box, elements are bleed-relative." Task 8's serializer, Task 10's canvas sizing, and Task 12's `cardRenderHtml.ts` all size their canvas/viewport to `CARD_PRESETS[preset].bleedW/bleedH` and place elements at raw `x/y` — no task applies an additional trim/safe offset to element coordinates (only the guide/crop-mark overlay is offset). Consistent.
3. **Watermark authority.** Only Task 3's `export-intent` route reads `getProgramLimits(...).watermark`. Task 11's `exportPng.ts` takes `watermark: boolean` as a caller-supplied parameter and never queries limits itself. Task 12's print handlers don't render a watermark at all in this plan — **flag for follow-up**: `export_pdf_print`/`export_png_print` currently ignore `export_records.watermark` entirely. Before shipping, extend `cardRenderHtml.ts`'s `pageHtml()` to accept a `watermark: boolean` param and overlay the same `Made with Fyxel` mark (mirroring Task 11's client overlay) when `record.watermark === true`, threading it from `claimAndLoadProject`'s returned `record.watermark` through to `renderCardDocHtml`. This is a small, well-scoped addition to Task 12 that should be done in the same PR — noted here because it was not in the original code block above.
4. **Bucket topology.** Task 4's `/api/assets` writes to `FYXEL_STORAGE` (backend's own R2 binding). Task 12's `cardRenderHtml.ts` reads those same objects via `env.VIDEO_UPLOAD_R2_BUCKET` (processor's override pointing at the identical physical bucket). Task 13's thumbnail upload writes back into that same bucket via the same override so Task 2's gallery route (which resolves URLs through backend's own `R2StorageService`) can serve it. Task 12's export PDFs/PNGs upload to the processor's own default bucket (unchanged from the `reportPdf.ts` precedent) since they're downloaded via the node media API, not backend's storage service. No task's output lands in a bucket its consumer can't read from.
5. **Error codes.** Every `ServiceError` code used across Tasks 2–4 (`VALIDATION_ERROR`, `NOT_FOUND`, `FORBIDDEN`, `CONFLICT`, `QUOTA_EXCEEDED`, `PAYLOAD_TOO_LARGE`, `PLAN_GATE_REQUIRED`, `NOT_IMPLEMENTED`, `INTERNAL_ERROR`) already exists in `fyxel-backend/src/errors/service-error.ts` with an HTTP status mapping — no new `ErrorCode` entries needed, so no `errors.<CODE>` i18n mirroring is required for this phase.
6. **`doc_version` 409 contract.** Task 3's `PUT /:id` throws `CONFLICT` (mapped to 409) on mismatch; Task 10's `useCardAutosave` catches `err.status === 409` (not `err.code === 'CONFLICT'`) — both are equivalent given the `ERROR_CODE_TO_HTTP_STATUS` mapping, but implementers should prefer the `status` check since `ApiError.status` is always numeric and doesn't require importing the backend's `ErrorCode` const into the portal.
7. **Test isolation from real Fabric.** Tasks 8, 10, 11 all document why Fabric v6 cannot be exercised under vitest+jsdom (no real `<canvas>` 2D context) and consistently fall back to lightweight fakes of the specific Fabric classes each file touches — no task claims false end-to-end canvas coverage.
8. **i18n.** Only Task 9 introduces new user-visible strings (`cards.json`); Tasks 10–11 reuse keys already defined there (`editor.*`, `export.*`) rather than inventing new ones inline — verified the key set in Task 9's `cards.json` covers every `t('...')` call referenced in Tasks 10–11's prose (autosave status, conflict toast, export dialog states).

---

### Critical Files for Implementation
- fyxel-portal/src/lib/schemas/program/docs.ts
- fyxel-backend/src/lib/schemas/program/docs.ts
- fyxel-backend/src/routes/program/projects.ts
- fyxel-portal/src/lib/editor/units.ts
- fyxel-processor/apps/processor/src/jobs/exportPrint.ts