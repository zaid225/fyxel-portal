// Shipped-tool fallback manifest (catalog-resilience layer).
//
// Why this file exists
// ─────────────────────────────────────────────────────────────────────────
// `useToolsCatalog()` resolves `/api/tools?includeComingSoon=true` to
// power the sidebar AND the per-tool detail page. ToolDetailPage looks up
// the clicked tool by `(category.slug, tool.slug)` inside that catalog
// payload and 404s when the lookup fails.
//
// That works when the live D1 / backend are in lock-step with the
// shipped page registry. In practice they drift:
//
//   - Backend not running locally → catalog fetch errors → every detail
//     route renders "Couldn't load this tool" instead of the working
//     page.
//   - Seed lags shipped pages → newly shipped tool isn't in the catalog
//     yet → sidebar still navigates to its URL, ToolDetailPage 404s.
//   - DB shows MVP-15 only, code-formatter family not seeded yet, etc.
//
// User-reported bug (2026-05-30): "i click sidebar route not found
// errror coming every time those tools exist atleast they should route
// and work". Confirmed by inspection — every entry in
// `SHIPPED_TOOL_PAGES` has a working page component but the route 404s
// when the catalog disagrees.
//
// What this file does
// ─────────────────────────────────────────────────────────────────────────
// Provides a static, build-time-known manifest of:
//   1. `(categorySlug, toolSlug)` → inferred `tool_id` mapping.
//   2. Minimal `{ PublicCategory, PublicTool }` fixture data for every
//      tool that has a registered shipped page.
//
// ToolDetailPage consults this fallback when the live catalog lookup
// fails. If the inferred `tool_id` has a shipped page, the page renders
// with the fallback fixture instead of 404. The behaviour is:
//
//   - Catalog has the tool             → render shipped page with live data (unchanged).
//   - Catalog missing the tool         → render shipped page with FIXTURE data (NEW).
//   - Catalog missing AND no shipped page → 404 (unchanged — there's no
//                                            page to render).
//
// Inference rule (slug ↔ id)
// ─────────────────────────────────────────────────────────────────────────
// Every shipped tool today follows the inventory convention:
//
//   tool_id = `${category_id}.${tool_id_local}`
//   categorySlug = category_id.replace(/_/g, '-')
//   toolSlug     = tool_id_local.replace(/_/g, '-')
//
// So the inverse is: replace hyphens with underscores on both sides:
//
//   toolId = `${categorySlug.replace(/-/g, '_')}.${toolSlug.replace(/-/g, '_')}`
//
// Tested against all 28 shipped tools as of 2026-05-30; round-trips.
//
// Maintenance contract
// ─────────────────────────────────────────────────────────────────────────
// The CATEGORY_META map below lists category-level metadata (slug, name,
// icon, description) for every category that has shipped tools today.
// Tool-level fixture data is sourced from `public/locales/en-US/tools.json`
// at module import time so adding a new shipped tool only requires:
//
//   1. Append to `SHIPPED_TOOL_PAGES` in `./index.ts` (existing).
//   2. Append to `tools.json` locale block (existing).
//
// New category? Add ONE entry to CATEGORY_META below.

import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';
import toolsLocale from '../../../../public/locales/en-US/tools.json';
import { SHIPPED_TOOL_PAGES } from './index';

/**
 * Category-level fallback metadata. Keyed by category slug (the value
 * that appears as the `:category` URL param).
 *
 * Source: planning/TOOLS_INVENTORY.json#meta.categories — these mirror
 * the inventory's `id` / `label` / `icon` / `description` / `priority`
 * fields verbatim. The DB seed (fyxel-backend/src/db/seeds/tool-categories.ts)
 * is the authoritative source; this map shadows it for offline / drift
 * cases only.
 */
const CATEGORY_META: Readonly<
  Record<
    string,
    { id: string; slug: string; name: string; icon: string; description: string; sort_order: number }
  >
> = Object.freeze({
  text: {
    id: 'cat_text',
    slug: 'text',
    name: 'Text Tools',
    icon: 'Type',
    description: 'Text manipulation, case conversion, counting, slugifying.',
    sort_order: 10,
  },
  'json-data': {
    id: 'cat_json_data',
    slug: 'json-data',
    name: 'JSON & Data Tools',
    icon: 'FileJson',
    description: 'JSON, CSV, YAML, and structured-data utilities.',
    sort_order: 20,
  },
  'encoding-security': {
    id: 'cat_encoding_security',
    slug: 'encoding-security',
    name: 'Encoding & Security Tools',
    icon: 'Lock',
    description: 'Encode, decode, hash, sign, verify.',
    sort_order: 30,
  },
  code: {
    id: 'cat_code',
    slug: 'code',
    name: 'Code & Dev Tools',
    icon: 'Code2',
    description: 'Formatters, minifiers, references, schema/type generators.',
    sort_order: 40,
  },
  color: {
    id: 'cat_color',
    slug: 'color',
    name: 'Color',
    icon: 'Palette',
    description: 'Color conversion, palettes, shades, contrast, and accessibility checks.',
    sort_order: 50,
  },
  // CSS & Design — first shipped tool: css.gradient_generator (2026-05-30).
  // Mirrors planning/TOOLS_INVENTORY.json categories[id=css]. Not in the
  // backend tool_categories seed (which only ships 8 launch categories);
  // surfacing this family relies on the fallback path until a backend
  // seed task lands a `css` row.
  css: {
    id: 'cat_css',
    slug: 'css',
    name: 'CSS & Design',
    icon: 'Paintbrush',
    description: 'CSS gradients, shadows, layout helpers, and design generators.',
    sort_order: 55,
  },
  // SVG — first shipped tool: svg.svg_to_png (2026-05-30). Same fallback
  // story as css: the `svg` row IS in the backend launch seed, but seed
  // lag + offline-dev still rely on the fallback path so the route
  // resolves regardless of live-catalog state.
  svg: {
    id: 'cat_svg',
    slug: 'svg',
    name: 'SVG Tools',
    icon: 'Image',
    description: 'SVG optimization, rasterization, conversion, and generative pattern tools.',
    sort_order: 60,
  },
  // Generators — first shipped tool: generators.qr_code_generator (2026-05-30).
  // Inventory categories[id=generators] — sort_order=70 keeps this below
  // svg (60) and above the remaining ai/networking/media/india/seo rows
  // that none of which has shipped a tool yet.
  generators: {
    id: 'cat_generators',
    slug: 'generators',
    name: 'Generators',
    icon: 'Sparkles',
    description:
      'QR codes, barcodes, random data, placeholder images, and tabular generators.',
    sort_order: 70,
  },
  // Math — first shipped batch: 16 pure-JS tools (unit converters,
  // calculators) via math-runner (2026-05-31).
  math: {
    id: 'cat_math',
    slug: 'math',
    name: 'Math & Calculators',
    icon: 'Calculator',
    description:
      'Unit converters, percentage/tip/BMI/loan calculators, base/Roman/scientific number transforms.',
    sort_order: 80,
  },
  // Time & date — 9 tools (timezone converter, unix timestamp, date diff,
  // cron explain, ISO formatter, age calc, world clock, stopwatch,
  // countdown) shipped 2026-05-31. Some are runner-backed
  // (time-date-runner), others are UI-only (stopwatch, world clock).
  'time-date': {
    id: 'cat_time_date',
    slug: 'time-date',
    name: 'Time & Date',
    icon: 'Clock',
    description:
      'Timezone conversion, Unix timestamps, date arithmetic, cron explainer, stopwatch, age + countdown calculators.',
    sort_order: 90,
  },
  networking: {
    id: 'cat_networking',
    slug: 'networking',
    name: 'Networking',
    icon: 'Network',
    description:
      'URL parsing/building, query string utilities, subnet/CIDR calculator, IPv4↔IPv6 helpers.',
    sort_order: 100,
  },
  'social-media': {
    id: 'cat_social_media',
    slug: 'social-media',
    name: 'Social Media',
    icon: 'Share2',
    description:
      'Character counters, thread splitters, Unicode style formatters, hashtag scaffolding, chat-export mocks.',
    sort_order: 110,
  },
  india: {
    id: 'cat_india',
    slug: 'india',
    name: 'India',
    icon: 'Landmark',
    description:
      'Validators for Indian government IDs: PAN, Aadhaar, GST. All local — no network calls, no PII leaves the browser.',
    sort_order: 120,
  },
  student: {
    id: 'cat_student',
    slug: 'student',
    name: 'Student & Academic',
    icon: 'GraduationCap',
    description:
      'School and college calculators, study aids, note tools, and exam helpers — all client-side. GPA, percentage/grade, Pomodoro timer, fraction/decimal converter, plus AI-powered writing aids in follow-up iterations.',
    sort_order: 125,
  },
  seo: {
    id: 'cat_seo',
    slug: 'seo',
    name: 'SEO',
    icon: 'Search',
    description:
      'Meta tags, schema markup, sitemaps, robots.txt, SERP/OG previews, keyword density, H1 audits, canonical URL helpers.',
    sort_order: 130,
  },
  'file-conversion': {
    id: 'cat_file_conversion',
    slug: 'file-conversion',
    name: 'File Conversion',
    icon: 'FileSymlink',
    description:
      'Convert between text-based formats: .env → JSON, CSV/JSON → HTML tables, TSV → CSV or JSON. Library-bound conversions (docx/xlsx/pdf/ico) live in a server-side runner.',
    sort_order: 140,
  },
  image: {
    id: 'cat_image',
    slug: 'image',
    name: 'Image',
    icon: 'Image',
    description:
      'Client-side image manipulation via Canvas API: resize, crop, rotate, flip, watermark, palette extraction, color picker, favicon generator, base64 round-trip. No upload.',
    sort_order: 20,
  },
  pdf: {
    id: 'cat_pdf',
    slug: 'pdf',
    name: 'PDF',
    icon: 'FileText',
    description:
      'Client-side PDF manipulation via pdf-lib: merge, split, rotate, extract pages, add watermark, convert images and SVG to PDF. OCR / compression / docx conversion stay server-bound.',
    sort_order: 25,
  },
  media: {
    id: 'cat_media',
    slug: 'media',
    name: 'Media Tools',
    icon: 'Video',
    description:
      'Client-side single-frame extraction from video via the native decoder + Canvas: screenshot at a timestamp, thumbnail maker. Transcode / trim / compress / GIF stay server-bound.',
    sort_order: 110,
  },
  ai: {
    id: 'cat_ai',
    slug: 'ai',
    name: 'AI',
    icon: 'Sparkles',
    description:
      'AI-powered text generation, rewriting, translation, and code explanation. Backend proxies to OpenRouter with free-model-first routing and Gemini 3.x fallback. Token counter and timezone convert run locally.',
    sort_order: 5,
  },
});

/**
 * DB-slug → inventory tool_id overrides. Most seeded slugs follow the
 * hyphen ↔ underscore convention documented above; these deviate (e.g.
 * slug `ai-image-detector` ↔ inventory id `ai.image_detection`), so the
 * pure transform can't recover the id. Keyed `${categorySlug}/${toolSlug}`.
 */
const SLUG_TO_TOOL_ID_OVERRIDES: Readonly<Record<string, string>> = Object.freeze({
  'ai/ai-image-detector': 'ai.image_detection',
  'ai/ai-video-detector': 'ai.video_detection',
  'ai/ai-blog-writer': 'ai.blog_writer',
});

/**
 * Reverse-derive the inventory `tool_id` from URL slug pair. Checks the
 * explicit override map first, then falls back to the pure string
 * transform — does not validate that the resulting id exists in any
 * registry.
 */
export function inferToolIdFromSlugs(categorySlug: string, toolSlug: string): string {
  const override = SLUG_TO_TOOL_ID_OVERRIDES[`${categorySlug}/${toolSlug}`];
  if (override) return override;
  return `${categorySlug.replace(/-/g, '_')}.${toolSlug.replace(/-/g, '_')}`;
}

/**
 * Extract the locale block for a given inventory tool_id. Returns
 * `null` if no block exists (so the caller can fall through). The
 * inventory id `code.html_beautify` maps to locale key `html_beautify`
 * (last segment).
 */
function readLocaleBlock(toolId: string): Record<string, unknown> | null {
  const localKey = toolId.split('.').slice(1).join('.');
  if (!localKey) return null;
  const blob = (toolsLocale as Record<string, unknown>)[localKey];
  return blob && typeof blob === 'object' ? (blob as Record<string, unknown>) : null;
}

function pickString(block: Record<string, unknown> | null, key: string, fallback: string): string {
  if (!block) return fallback;
  const v = block[key];
  return typeof v === 'string' ? v : fallback;
}

/**
 * Build a minimal `{ category, tool }` fixture for the shipped page to
 * consume. Returns `null` when no shipped page exists for the inferred
 * `tool_id` — caller should fall through to the standard 404.
 */
export function findShippedToolFallback(
  categorySlug: string,
  toolSlug: string,
): { category: PublicCategory; tool: PublicTool } | null {
  const toolId = inferToolIdFromSlugs(categorySlug, toolSlug);
  // Only emit a fallback for tools that actually have a shipped page
  // component registered. Otherwise we'd 200 with an empty shell.
  if (!(toolId in SHIPPED_TOOL_PAGES)) return null;

  const catMeta = CATEGORY_META[categorySlug];
  if (!catMeta) return null;

  const localeBlock = readLocaleBlock(toolId);
  const localKey = toolId.split('.').slice(1).join('.');

  const tool: PublicTool = {
    id: toolId,
    slug: toolSlug,
    category_id: catMeta.id,
    name: pickString(localeBlock, 'title', humanizeSlug(toolSlug)),
    description_md: pickString(localeBlock, 'description', ''),
    input_type: 'form',
    output_type: 'text',
    plan_gate: 'free',
    metadata: null,
    sort_order: 1000,
    is_active: true,
  };

  const category: PublicCategory = {
    id: catMeta.id,
    slug: catMeta.slug,
    name: catMeta.name,
    icon: catMeta.icon,
    description: catMeta.description,
    sort_order: catMeta.sort_order,
    is_active: true,
    metadata: null,
    tools: [tool],
  };

  // Suppress unused warning — locale-key debug aid retained for grep.
  void localKey;

  return { category, tool };
}

function humanizeSlug(slug: string): string {
  return slug
    .split('-')
    .map((p) => (p.length === 0 ? p : p[0]!.toUpperCase() + p.slice(1)))
    .join(' ');
}

/**
 * The set of category slugs we know about — exported for debugging /
 * smoke tests. Future Ralph iterations adding a new category MUST add
 * an entry to `CATEGORY_META` above; this getter is the canary.
 */
export const FALLBACK_CATEGORY_SLUGS: readonly string[] = Object.freeze(
  Object.keys(CATEGORY_META),
);
