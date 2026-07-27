// AI Blog Writer — FE mirrors of the Worker's phase contracts.
//
// KEEP IN SYNC with fyxel-backend/src/services/ai/blog.ts (the zod source of
// truth): BlogResearchSchema / BlogOutlineSchema / BlogWriteResult /
// BlogAuditResult and the request-input bounds (targetWords 800-3000 default
// 1500, topic ≤500 chars, continuity tail ≤2000 chars). The page validates
// backend responses with these schemas before rendering, so a drifted contract
// fails loudly instead of half-rendering.

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Shared bounds (mirror the Worker's request-input schema)
// ---------------------------------------------------------------------------

export const BLOG_TOPIC_MAX = 500;
export const BLOG_AUDIENCE_MAX = 200;
export const BLOG_TONE_MAX = 120;
export const BLOG_TARGET_WORDS_MIN = 800;
export const BLOG_TARGET_WORDS_MAX = 3000;
export const BLOG_TARGET_WORDS_DEFAULT = 1500;
/** The write phase only ever receives the LAST 2000 chars of prior sections. */
export const BLOG_PRIOR_TAIL_MAX = 2000;

// ---------------------------------------------------------------------------
// Topic form (step 1) — validation messages are stable i18n KEY suffixes,
// rendered via t(`blog_writer.validation_<key>`) (same convention as the
// humanizer form schema).
// ---------------------------------------------------------------------------

export const blogTopicFormSchema = z.object({
  topic: z.string().trim().min(1, 'required').max(BLOG_TOPIC_MAX, 'topic_too_long'),
  audience: z.string().trim().max(BLOG_AUDIENCE_MAX, 'audience_too_long'),
  tone: z.string().trim().max(BLOG_TONE_MAX, 'tone_too_long'),
  // Plain z.number() (NOT z.coerce — its `unknown` input type breaks the RHF
  // resolver typing); the form registers this field with { valueAsNumber: true }.
  targetWords: z
    .number('words_out_of_range')
    .int('words_out_of_range')
    .min(BLOG_TARGET_WORDS_MIN, 'words_out_of_range')
    .max(BLOG_TARGET_WORDS_MAX, 'words_out_of_range'),
});

export type BlogTopicFormData = z.infer<typeof blogTopicFormSchema>;

// ---------------------------------------------------------------------------
// research → BlogResearchResult
// ---------------------------------------------------------------------------

export const blogSourceSchema = z.object({
  title: z.string(),
  url: z.string().min(1),
  snippet: z.string(),
  publishedAt: z.string().optional(),
});

export const blogResearchResultSchema = z.object({
  queries: z.array(z.string()),
  sources: z.array(blogSourceSchema),
  keyFindings: z.array(z.object({ claim: z.string(), sourceUrls: z.array(z.string()) })),
  stats: z.array(z.object({ value: z.string(), context: z.string(), sourceUrl: z.string() })),
  model_used: z.string(),
});

export type BlogSource = z.infer<typeof blogSourceSchema>;
export type BlogResearchResult = z.infer<typeof blogResearchResultSchema>;

// ---------------------------------------------------------------------------
// outline → BlogOutlineResult (user-EDITABLE before the write phase)
// ---------------------------------------------------------------------------

export const blogOutlineSectionSchema = z.object({
  id: z.string().min(1),
  heading: z.string(),
  bullets: z.array(z.string()),
  targetWords: z.number().int(),
  sourceUrls: z.array(z.string()),
});

export const blogOutlineResultSchema = z.object({
  title: z.string(),
  metaDescription: z.string(),
  sections: z.array(blogOutlineSectionSchema).min(1),
  faq: z.array(z.object({ q: z.string(), a: z.string() })),
});

export type BlogOutlineSection = z.infer<typeof blogOutlineSectionSchema>;
export type BlogOutlineResult = z.infer<typeof blogOutlineResultSchema>;

// ---------------------------------------------------------------------------
// FAQ (editable Q&A pairs) — the source of the published FAQPage schema.org
// markup. FAQ data lives on `outline.faq` (the AI generates it in the outline
// phase; custom/block drafts seed it empty), so it round-trips through the
// {v:1} snapshot with the outline — no separate snapshot field.
//
// Bounds reconcile the LIVE backend contracts (the prompt's "q≤200/a≤500"
// matched no live schema):
//   • PATCH wire (fyxel-backend posts.ts patchBodySchema): q 1–500, a 1–4000,
//     ≤8 — the hard limit the autosave PATCH must satisfy.
//   • AI generator (fyxel-backend services/ai/blog.ts): q≤300, a≤600 — the
//     shape of the FAQ the editor is SEEDED with.
// The editor caps at the GENERATOR bounds so any AI-seeded FAQ always fits the
// inputs, and every saved item stays comfortably inside the PATCH wire limits.
// ---------------------------------------------------------------------------

/** Max FAQ pairs — mirrors the Worker's `.max(8)` on both faq schemas. */
export const BLOG_FAQ_MAX = 8;
/** Question char cap (AI-generator bound; well under the PATCH wire's 500). */
export const BLOG_FAQ_Q_MAX = 300;
/** Answer char cap (AI-generator bound; well under the PATCH wire's 4000). */
export const BLOG_FAQ_A_MAX = 600;
/** Hard wire ceilings the PATCH body enforces (defensive clamp before send). */
export const BLOG_FAQ_Q_WIRE_MAX = 500;
export const BLOG_FAQ_A_WIRE_MAX = 4000;

/** One editable FAQ Q&A pair (mirrors outline.faq + the seo.faq projection). */
export interface BlogFaqItem {
  q: string;
  a: string;
}

/**
 * The exact wire shape the autosave PATCH sends (fyxel-backend posts.ts
 * `patchBodySchema.faq`): only COMPLETE pairs (both sides non-empty), trimmed,
 * clamped to the wire ceilings, capped at 8 — so a half-filled row never 400s
 * the whole autosave. Empty result is a valid "clear the FAQ" payload.
 */
export function toFaqPatchPayload(faq: readonly BlogFaqItem[]): BlogFaqItem[] {
  return faq
    .map((f) => ({
      q: f.q.trim().slice(0, BLOG_FAQ_Q_WIRE_MAX),
      a: f.a.trim().slice(0, BLOG_FAQ_A_WIRE_MAX),
    }))
    .filter((f) => f.q.length > 0 && f.a.length > 0)
    .slice(0, BLOG_FAQ_MAX);
}

// ---------------------------------------------------------------------------
// write → BlogWriteResult (ONE section per call)
// ---------------------------------------------------------------------------

export const blogWriteResultSchema = z.object({
  sectionId: z.string(),
  markdown: z.string().min(1),
  model_used: z.string(),
});

export type BlogWriteResult = z.infer<typeof blogWriteResultSchema>;

// ---------------------------------------------------------------------------
// audit → BlogAuditResult
// ---------------------------------------------------------------------------

// DetectorV2Result rides through verbatim — the shared detection types own its
// full shape (components/tools/detection/types.ts); validate loosely here.
export const blogAuditResultSchema = z.object({
  detector: z.unknown().nullable(),
  stylometrics: z.record(z.string(), z.number()).nullable(),
  citationCoverage: z.object({
    claimsChecked: z.number(),
    claimsWithSource: z.number(),
    uncited: z.array(z.string()),
  }),
  suggestions: z.array(z.object({ severity: z.enum(['info', 'warn']), message: z.string() })),
  caveat: z.string(),
});

export type BlogAuditResult = z.infer<typeof blogAuditResultSchema>;

// ---------------------------------------------------------------------------
// images → BlogImagesResult (Unsplash photo slots; hero = sectionId null)
// ---------------------------------------------------------------------------

// KEEP IN SYNC with fyxel-backend/src/services/ai/unsplash.ts (BlogImage) and
// src/services/ai/blog.ts (BlogImageSlot / BlogImagesResult). Photos are
// HOTLINKED Unsplash URLs; authorUrl/photoUrl already carry the UTM params the
// Unsplash attribution guidelines require — render them verbatim.
export const blogImageSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  thumbUrl: z.string().min(1),
  width: z.number(),
  height: z.number(),
  color: z.string().nullable(),
  alt: z.string(),
  authorName: z.string().min(1),
  authorUrl: z.string().min(1),
  photoUrl: z.string().min(1),
  downloadLocation: z.string().min(1),
});

export const blogImageSlotSchema = z.object({
  sectionId: z.string().nullable(),
  query: z.string(),
  alt: z.string(),
  candidates: z.array(blogImageSchema).min(1),
});

export const blogImagesResultSchema = z.object({
  slots: z.array(blogImageSlotSchema),
});

export type BlogImage = z.infer<typeof blogImageSchema>;
export type BlogImageSlot = z.infer<typeof blogImageSlotSchema>;
export type BlogImagesResult = z.infer<typeof blogImagesResultSchema>;

// ── Image provenance (Pillar: image sources) ────────────────────────────────
// Where an included image came from. 'unsplash' hotlinks + carries attribution;
// 'ai' is generated on the Worker; 'upload'/'external' are user-provided and
// stored by the Worker (external links are IMPORTED, never hotlinked). Only
// 'unsplash' renders the "Photo by … on Unsplash" caption.
export const BLOG_IMAGE_SOURCES = ['unsplash', 'ai', 'upload', 'external'] as const;
export type BlogImageSource = (typeof BLOG_IMAGE_SOURCES)[number];
export const blogImageSourceSchema = z.enum(BLOG_IMAGE_SOURCES);

/** Hard caps for user-provided images (mirror the Worker's upload contract). */
export const BLOG_IMAGE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024; // 8MB
export const BLOG_IMAGE_UPLOAD_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const BLOG_IMAGE_ALT_MAX = 300;
export const BLOG_IMAGE_AI_PROMPT_MAX = 500;

export interface BlogImageFileError {
  /** i18n error-code key rendered via t('errors.<code>'). */
  code: 'INVALID_FILE_TYPE' | 'PAYLOAD_TOO_LARGE';
}

/**
 * Client-side pre-check for a user-selected image file BEFORE it hits the
 * Worker (type allowlist + 8MB cap). Returns null when acceptable, else the
 * i18n error code to surface. Exported for unit tests + reuse across the
 * upload dropzone in every editor surface.
 */
export function validateBlogImageFile(file: { type: string; size: number }): BlogImageFileError | null {
  if (!(BLOG_IMAGE_UPLOAD_MIME as readonly string[]).includes(file.type)) {
    return { code: 'INVALID_FILE_TYPE' };
  }
  if (file.size > BLOG_IMAGE_UPLOAD_MAX_BYTES) {
    return { code: 'PAYLOAD_TOO_LARGE' };
  }
  return null;
}

/**
 * A user-provided or AI-generated image the author attached to the draft
 * (parallel to Unsplash `imageSlots`). Carries only what the reader needs —
 * no attribution fields (those are Unsplash-only). Rides the {v:1} snapshot +
 * the autosave `images` payload alongside the Unsplash selections.
 */
export const blogCustomImageSchema = z.object({
  id: z.string().min(1),
  sectionId: z.string().nullable(),
  url: z.string().min(1),
  thumbUrl: z.string().min(1),
  alt: z.string(),
  color: z.string().nullable(),
  source: blogImageSourceSchema,
});
export type BlogCustomImage = z.infer<typeof blogCustomImageSchema>;

/** One image the user actually kept: its section target + provenance. */
export interface IncludedBlogImage {
  sectionId: string | null;
  alt: string;
  image: BlogImage;
  /** Provenance — only 'unsplash' emits the attribution caption. */
  source: BlogImageSource;
}

/** Lift a stored custom image into the shared IncludedBlogImage shape. */
export function customToIncludedImage(c: BlogCustomImage): IncludedBlogImage {
  return {
    sectionId: c.sectionId,
    alt: c.alt,
    source: c.source,
    image: {
      id: c.id,
      url: c.url,
      thumbUrl: c.thumbUrl,
      width: 0,
      height: 0,
      color: c.color,
      alt: c.alt,
      // Non-Unsplash images have no attribution — empty strings keep the
      // BlogImage shape intact without ever rendering a credit line.
      authorName: '',
      authorUrl: '',
      photoUrl: '',
      downloadLocation: '',
    },
  };
}

// ---------------------------------------------------------------------------
// Response guards (the page validates outputs.data with these before render)
// ---------------------------------------------------------------------------

export function isBlogImagesResult(v: unknown): v is BlogImagesResult {
  return blogImagesResultSchema.safeParse(v).success;
}

export function isBlogResearchResult(v: unknown): v is BlogResearchResult {
  return blogResearchResultSchema.safeParse(v).success;
}

export function isBlogOutlineResult(v: unknown): v is BlogOutlineResult {
  return blogOutlineResultSchema.safeParse(v).success;
}

export function isBlogWriteResult(v: unknown): v is BlogWriteResult {
  return blogWriteResultSchema.safeParse(v).success;
}

export function isBlogAuditResult(v: unknown): v is BlogAuditResult {
  return blogAuditResultSchema.safeParse(v).success;
}

// ---------------------------------------------------------------------------
// Draft assembly helper — title + sections in outline order.
//
// KEEP IN SYNC — server twin: fyxel-backend/src/services/blog/assemble.ts
// (assembleBlogMarkdown) mirrors imageMarkdown + assembleDraftMarkdown
// EXACTLY (its parity test pins the assembled output against this file's
// fixtures). If you change the assembly/caption format here, change BOTH.
// ---------------------------------------------------------------------------

/**
 * One embedded image: hotlinked/hosted photo + the VISIBLE figure caption.
 * The caption is `{descriptive} — <credit>`: the descriptive text is the alt
 * sentence (screen readers keep the plain alt attribute), and the credit is
 * the Unsplash attribution ("Photo by {author} on Unsplash", both linked,
 * URLs already UTM-tagged by the backend) or, for source:'ai',
 * "AI-generated illustration". User-provided images (upload/external — and
 * defensively anything without an Unsplash author) carry NO credit line:
 * caption is the descriptive text alone, omitted entirely without one.
 * Survives md/html export verbatim.
 */
function imageMarkdown(included: IncludedBlogImage): string {
  const alt = (included.alt || included.image.alt).replace(/[\[\]]/g, '');
  const descriptive = alt.trim();
  const img = `![${alt}](${included.image.url})`;
  const prefix = descriptive ? `${descriptive} — ` : '';
  if (included.source === 'ai') {
    return `${img}\n\n*${prefix}AI-generated illustration*`;
  }
  if (included.source === 'upload' || included.source === 'external' || !included.image.authorName) {
    return descriptive ? `${img}\n\n*${descriptive}*` : img;
  }
  return `${img}\n\n*${prefix}Photo by [${included.image.authorName}](${included.image.authorUrl}) on [Unsplash](${included.image.photoUrl})*`;
}

/**
 * Assemble the final markdown draft: `# title` then each written section in
 * OUTLINE order (skipping any section that has no markdown yet — e.g. after an
 * aborted write run). Included images embed as hotlinked markdown + attribution
 * caption: the hero (sectionId null) directly under the title, section images
 * directly under their section's markdown block heading.
 */
export function assembleDraftMarkdown(
  outline: BlogOutlineResult,
  sectionsMarkdown: Record<string, string>,
  includedImages: IncludedBlogImage[] = [],
): string {
  const bySection = new Map<string | null, IncludedBlogImage>();
  for (const inc of includedImages) {
    if (!bySection.has(inc.sectionId)) bySection.set(inc.sectionId, inc);
  }

  const parts: string[] = [`# ${outline.title.trim()}`];
  const hero = bySection.get(null);
  if (hero) parts.push(imageMarkdown(hero));

  for (const section of outline.sections) {
    const md = sectionsMarkdown[section.id];
    if (!md || !md.trim()) continue;
    const image = bySection.get(section.id);
    if (!image) {
      parts.push(md.trim());
      continue;
    }
    // The write phase starts every section with its `## heading` line — inject
    // the image right after it so the photo sits under the heading. Fall back
    // to image-after-block when a section doesn't start with a heading.
    const trimmed = md.trim();
    const newlineIdx = trimmed.indexOf('\n');
    if (trimmed.startsWith('##') && newlineIdx !== -1) {
      parts.push(
        `${trimmed.slice(0, newlineIdx).trimEnd()}\n\n${imageMarkdown(image)}\n\n${trimmed.slice(newlineIdx + 1).trimStart()}`,
      );
    } else {
      parts.push(trimmed, imageMarkdown(image));
    }
  }
  return parts.join('\n\n');
}

// ---------------------------------------------------------------------------
// Track C — blog PLATFORM contracts (persistence + publish + public routes).
// Everything below is ADDITIVE: FE mirrors of the Track B `/api/blog/*`
// endpoints, developed against the agreed shapes and parsed LENIENTLY
// (optional/defaulted fields) so the portal degrades gracefully while the
// backend is still landing.
// ---------------------------------------------------------------------------

// ── Slug (publish step) ────────────────────────────────────────────────────
// Port of the text.text_to_slug rules (lib/runners/text-runner.ts):
// NFKD-normalize + strip combining marks (diacritics), lowercase, drop
// non-alphanumerics, whitespace → '-', collapse repeats, trim edge dashes.

export const BLOG_SLUG_MAX = 80;

/** Valid published slug: lowercase alphanumeric runs joined by SINGLE dashes. */
export const BLOG_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyBlogTitle(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BLOG_SLUG_MAX)
    .replace(/-+$/g, '');
}

export function isValidBlogSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= BLOG_SLUG_MAX && BLOG_SLUG_REGEX.test(slug);
}

// ── Editor-state snapshot (autosave payload, version-guarded) ──────────────
// The reducer state serialized into `editor_state` on the server draft. The
// version literal is the guard: hydration REJECTS any snapshot whose `v` is
// not the current version instead of half-rebuilding state from a future
// shape. `imageSelections` is keyed by STRING slot index (JSON object keys);
// the reducer converts back to numeric keys on hydrate.

export const BLOG_EDITOR_SNAPSHOT_VERSION = 1 as const;

export const blogSnapshotResumeSchema = z.enum([
  'idle',
  'research_ready',
  'outline_ready',
  'draft_ready',
]);

export const blogImageSelectionSnapshotSchema = z.object({
  candidateIndex: z.number().int().min(0),
  included: z.boolean(),
});

// ── Presentation (P3: theme + layout) ─────────────────────────────────────
// The reader-facing appearance the post publishes with. IDs only — the Worker
// (P3-A) bakes the authoritative token snapshot from the shared theme registry
// at publish; the portal only carries the chosen ids + light/dark/auto mode.
export const BLOG_PRESENTATION_MODES = ['light', 'dark', 'auto'] as const;
export const blogPresentationModeSchema = z.enum(BLOG_PRESENTATION_MODES);

/**
 * Google Fonts override (free feature). Each field is a font id from
 * `blog-font-registry.json`; absent = the theme/layout default font. The
 * Worker resolves the ids to a css2 URL (`fontsHref`) + `font-family` CSS it
 * bakes at publish — the portal only carries the chosen ids.
 */
export const blogFontsSchema = z.object({
  heading: z.string().optional(),
  body: z.string().optional(),
});
export type BlogFonts = z.infer<typeof blogFontsSchema>;

export const blogPresentationSchema = z.object({
  /** Theme registry id (`blog-theme-registry.json`); null = default theme. */
  themeId: z.string().nullable().default(null),
  /** Layout template id (frozen 12); defaults to the free `classic`. */
  layoutId: z.string().default('classic'),
  /** Reader color mode: follow the reader's system (`auto`) or force one. */
  mode: blogPresentationModeSchema.default('auto'),
  /**
   * Google Fonts override (heading/body). Optional + additive — a pre-fonts
   * snapshot has none and hydrates without a version bump; omitted from the
   * PATCH body when unset so the server keeps the theme default.
   */
  fonts: blogFontsSchema.optional(),
});

export type BlogPresentationMode = (typeof BLOG_PRESENTATION_MODES)[number];
export type BlogPresentation = z.infer<typeof blogPresentationSchema>;

// ── Content-type + audience targeting (Pillar 2) ───────────────────────────
// FROZEN contract (P2-A owns the server twin): 16 content-type ids, an
// all-optional audience object, and targeting that rides in the snapshot +
// PATCH body. The Worker prefills these zero-LLM from the planner/outline; the
// portal lets the author override them and reset back to the auto picks.

/** The 16 frozen content-type ids (each maps to an outline pattern + schema type). */
export const BLOG_CONTENT_TYPE_IDS = [
  'how-to',
  'listicle',
  'tutorial',
  'comparison',
  'review',
  'case-study',
  'opinion',
  'news',
  'interview',
  'guide',
  'glossary',
  'faq',
  'checklist',
  'roundup',
  'explainer',
  'story',
] as const;

export type BlogContentType = (typeof BLOG_CONTENT_TYPE_IDS)[number];
export const blogContentTypeSchema = z.enum(BLOG_CONTENT_TYPE_IDS);

export function isBlogContentType(v: unknown): v is BlogContentType {
  return typeof v === 'string' && (BLOG_CONTENT_TYPE_IDS as readonly string[]).includes(v);
}

/** Search intent (AEO/GEO signal). Optional — absent = unspecified. */
export const BLOG_AUDIENCE_INTENTS = [
  'informational',
  'commercial',
  'transactional',
  'navigational',
] as const;
export type BlogAudienceIntent = (typeof BLOG_AUDIENCE_INTENTS)[number];
export const blogAudienceIntentSchema = z.enum(BLOG_AUDIENCE_INTENTS);

/** Suggested expertise levels (free text; the UI offers these as a datalist). */
export const BLOG_EXPERTISE_LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'] as const;

/** Max length for a free-text audience field. */
export const BLOG_AUDIENCE_FIELD_MAX = 120;

/** Audience targeting — every field optional (FROZEN shape). */
export const blogAudienceSchema = z.object({
  primary: z.string().max(BLOG_AUDIENCE_FIELD_MAX).optional(),
  expertiseLevel: z.string().max(BLOG_AUDIENCE_FIELD_MAX).optional(),
  intent: blogAudienceIntentSchema.optional(),
  region: z.string().max(BLOG_AUDIENCE_FIELD_MAX).optional(),
  tone: z.string().max(BLOG_AUDIENCE_FIELD_MAX).optional(),
});
export type BlogAudience = z.infer<typeof blogAudienceSchema>;

/**
 * Targeting state carried on the draft. `auto` = the author is riding the AI's
 * domain-default picks (nothing overridden); it flips false on the first
 * manual edit and the reset affordance flips it back true + clears overrides.
 */
export const blogTargetingSchema = z.object({
  contentType: blogContentTypeSchema.nullable().default(null),
  audience: blogAudienceSchema.default({}),
  auto: z.boolean().default(true),
});
export type BlogTargeting = z.infer<typeof blogTargetingSchema>;

export const DEFAULT_BLOG_TARGETING: BlogTargeting = {
  contentType: null,
  audience: {},
  auto: true,
};

/** True when the audience object carries no set field. */
export function isEmptyAudience(a: BlogAudience): boolean {
  return (
    !a.primary?.trim() &&
    !a.expertiseLevel?.trim() &&
    !a.intent &&
    !a.region?.trim() &&
    !a.tone?.trim()
  );
}

// ── Tags (Pillar 2) ─────────────────────────────────────────────────────────
// FROZEN slug rule: ^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$ (2–40 chars, lowercase,
// no leading/trailing dash). Storage is a join table keyed by slug; the portal
// carries {slug,name} chips and sends the slugs on PATCH/publish.

export const BLOG_TAGS_MAX = 8;
export const BLOG_TAG_NAME_MAX = 40;
export const BLOG_TAG_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])$/;

export const blogTagSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
});
export type BlogTag = z.infer<typeof blogTagSchema>;

/** Slugify a free-text tag label into the frozen tag-slug charset. */
export function slugifyTag(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, BLOG_TAG_NAME_MAX)
    .replace(/-+$/g, '');
}

/** Valid tag slug per the frozen regex (2–40 chars). */
export function isValidTagSlug(slug: string): boolean {
  return BLOG_TAG_SLUG_REGEX.test(slug);
}

export function parseBlogTag(v: unknown): BlogTag | null {
  const r = blogTagSchema.safeParse(v);
  return r.success ? r.data : null;
}

// ── @Mentions (Pillar 2) ────────────────────────────────────────────────────
// Username charset ^[a-z0-9_]{3,20}$ (FROZEN). The editor inserts `@username`
// text; the server verifies + links only resolvable usernames at publish, so
// unresolved @text simply stays plain. `parseMentions` mirrors the anti-abuse
// cap the server enforces (≤10 mentions/post).

export const BLOG_USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;
export const BLOG_USERNAME_MIN = 3;
export const BLOG_USERNAME_MAX = 20;
export const BLOG_MENTIONS_MAX = 10;

/** Extract the unique, order-preserving @usernames from body/comment text. */
export function parseMentions(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  // A mention starts at string-start or after a non-username char (so emails
  // like a@b never match — the char before @ must not be a username char).
  const re = /(?:^|[^a-z0-9_@])@([a-z0-9_]{3,20})(?![a-z0-9_])/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const u = m[1]?.toLowerCase();
    if (u && !seen.has(u)) {
      seen.add(u);
      out.push(u);
    }
  }
  return out;
}

/**
 * Which blank-editor surface a "write my own" draft uses (Batch 4). Optional +
 * additive: a pre-B4 snapshot has no `entryMode` and hydrates via the existing
 * single-`custom`-section derivation (→ the Tier-A markdown editor) without a
 * version bump. `'block'` routes the resume back into the Tier-C block editor.
 */
export const blogSnapshotEntryModeSchema = z.enum(['custom', 'block']);
export type BlogSnapshotEntryMode = z.infer<typeof blogSnapshotEntryModeSchema>;

export const blogEditorStateSnapshotSchema = z.object({
  v: z.literal(BLOG_EDITOR_SNAPSHOT_VERSION),
  topic: z.string(),
  options: z.object({
    audience: z.string(),
    tone: z.string(),
    targetWords: z.number().int(),
  }),
  research: blogResearchResultSchema.nullable(),
  outline: blogOutlineResultSchema.nullable(),
  sectionsMarkdown: z.record(z.string(), z.string()),
  imageSlots: z.array(blogImageSlotSchema),
  imageSelections: z.record(z.string(), blogImageSelectionSnapshotSchema),
  /**
   * User-provided + AI-generated images (upload/import/generate). Optional +
   * additive — a snapshot written before this feature has none and hydrates to
   * `[]` without a version bump.
   */
  customImages: z.array(blogCustomImageSchema).optional(),
  /**
   * Whether the FAQ section is published (default true). Optional + additive —
   * a pre-toggle snapshot has none and hydrates to `true` (FAQ on) so existing
   * drafts keep publishing their FAQ.
   */
  faqEnabled: z.boolean().optional(),
  /**
   * Chosen theme + layout (P3). Optional for backward compatibility — a
   * snapshot written before P3 has no `presentation` and hydrates to the
   * default appearance without a version bump.
   */
  presentation: blogPresentationSchema.optional(),
  /**
   * Content-type + audience targeting (Pillar 2). Optional for backward
   * compatibility — a pre-P2 snapshot has no `targeting` and hydrates to the
   * default (auto) targeting without a version bump.
   */
  targeting: blogTargetingSchema.optional(),
  /** Editable tag chips (Pillar 2). Optional for backward compatibility. */
  tags: z.array(blogTagSchema).optional(),
  /**
   * Blank-editor surface (Batch 4 / Tier C). Optional — absent on pre-B4
   * snapshots, which resume into the Tier-A markdown editor as before.
   */
  entryMode: blogSnapshotEntryModeSchema.optional(),
  /** Phase-ish resume marker — a HINT; hydration re-derives the safe phase. */
  resume: blogSnapshotResumeSchema,
});

export type BlogSnapshotResume = z.infer<typeof blogSnapshotResumeSchema>;
export type BlogEditorStateSnapshot = z.infer<typeof blogEditorStateSnapshotSchema>;

export function isBlogEditorStateSnapshot(v: unknown): v is BlogEditorStateSnapshot {
  return blogEditorStateSnapshotSchema.safeParse(v).success;
}

// ── Shared image shape ─────────────────────────────────────────────────────

/**
 * A stored blog image as the public + owner projections expose it.
 *
 * Defined ABOVE the projections that reference it — a `const` referenced before
 * its initializer runs is a TDZ ReferenceError at module load, not a type error.
 *
 * `sectionId` is null for the HERO image and a section id otherwise; cover
 * selection prefers the hero (see coverOf in BlogCards). Tolerated absent so
 * older payloads still parse.
 */
export const blogPublicImageSchema = z.object({
  url: z.string().min(1),
  alt: z.string().optional().default(''),
  color: z.string().nullable().optional().default(null),
  thumbUrl: z.string().nullable().optional().default(null),
  sectionId: z.string().nullable().optional().default(null),
  /**
   * Attribution (site-audit batch): the Worker projection has ALWAYS sent
   * these, but this schema silently stripped them — so when the reader began
   * deduping the body's leading figure (which carried the baked caption), the
   * hero lost its alt-text caption + "Photo by … on Unsplash" credit entirely
   * (user-reported). '' = non-Unsplash image (no credit line, by convention).
   */
  authorName: z.string().optional().default(''),
  authorUrl: z.string().optional().default(''),
  photoUrl: z.string().optional().default(''),
  caption: z.string().nullable().optional().default(null),
});

// ── Own-post projections (draft list / publish responses) ─────────────────

export const blogOwnPostProjectionSchema = z.object({
  id: z.string().min(1),
  title: z.string().nullable().optional().default(null),
  slug: z.string().nullable().optional().default(null),
  status: z.string().optional().default('draft'),
  visibility: z.string().nullable().optional().default(null),
  publicUrl: z.string().nullable().optional().default(null),
  updatedAt: z.string().nullable().optional().default(null),
  /**
   * When the post first went live (published posts). Tolerated absent — the
   * calendar/list views fall back to `updatedAt` for placement when it's null.
   */
  publishedAt: z.string().nullable().optional().default(null),
  /**
   * Scheduled publish time (ISO) for posts queued to go live later. Non-null →
   * the post is in the `scheduled` state; the workflow map places its chip on
   * this day. Tolerated absent on backends that don't support scheduling yet.
   */
  scheduledAt: z.string().nullable().optional().default(null),
  /**
   * "My posts" card metadata (additive — tolerated absent on older backends).
   * `readMinutes` / `wordCount` drive the card meta; the card falls back to
   * computing read time from `wordCount` when only that is present.
   */
  readMinutes: z.number().nullable().optional().default(null),
  wordCount: z.number().nullable().optional().default(null),
  /**
   * Stored images. The owner list projection (light) carries these, but the
   * schema previously omitted the field so zod STRIPPED it — which is why the
   * "My posts" cards hardcoded `image={null}` and every card showed a generated
   * letter-gradient even for posts with real photos.
   */
  images: z.array(blogPublicImageSchema).optional().default([]),
});

export type BlogOwnPostProjection = z.infer<typeof blogOwnPostProjectionSchema>;

export function parseBlogOwnPostProjection(v: unknown): BlogOwnPostProjection | null {
  const r = blogOwnPostProjectionSchema.safeParse(v);
  return r.success ? r.data : null;
}

/**
 * Monthly publish quota (own-list GET → counts.monthly). `used` is the count of
 * posts published in the current calendar month; `limit` is the plan cap
 * (free 5 / starter 20 / pro 100) or null for unlimited (team). Tolerated
 * absent so the meter self-hides on backends that don't report it yet.
 */
export const blogMonthlyQuotaSchema = z.object({
  used: z.number().optional().default(0),
  limit: z.number().nullable().optional().default(null),
  /**
   * Credits-overflow (deployed contract): once `used >= limit`, publishing/
   * scheduling one more post over quota costs `overflowCost` credits, charged
   * against `creditBalance`. Both tolerated absent (older Worker) → default 0,
   * which reads as "no overflow offered" so the confirm flow self-disables.
   */
  overflowCost: z.number().optional().default(0),
  creditBalance: z.number().optional().default(0),
});
export type BlogMonthlyQuota = z.infer<typeof blogMonthlyQuotaSchema>;

/** Draft-list counts header (GET /api/blog/posts → counts). */
export const blogOwnPostCountsSchema = z.object({
  total: z.number().optional().default(0),
  published: z.number().optional().default(0),
  drafts: z.number().optional().default(0),
  /** Monthly publish usage (additive — null/absent = the meter self-hides). */
  monthly: blogMonthlyQuotaSchema.nullable().optional().default(null),
});
export type BlogOwnPostCounts = z.infer<typeof blogOwnPostCountsSchema>;

/** Public author-page projection (GET /api/blog/public/author/:username). */
export const blogPublicAuthorProfileSchema = z.object({
  username: z.string(),
  displayName: z.string().nullable().optional().default(null),
  avatarUrl: z.string().nullable().optional().default(null),
  publishedCount: z.number().optional().default(0),
});
export type BlogPublicAuthorProfile = z.infer<typeof blogPublicAuthorProfileSchema>;

// ── Public projections (GET /api/blog/public/:slug + /api/blog/public) ────

export const blogPublicAuthorSchema = z.object({
  /**
   * DISPLAY LABEL from the frozen author_display snapshot ("Zaid Ansari") —
   * despite the historical name, this is NOT a linkable handle. Render it;
   * never build /blog/author URLs or follow calls from it.
   */
  username: z.string(),
  avatarUrl: z.string().nullable().optional().default(null),
  /**
   * The author's CLAIMED handle (users.username), resolved by the Worker at
   * read time (additive 2026-07-20 — author links/follows built from the
   * display label 404'd). Null/absent → unclaimed: show a non-linked byline
   * and no follow button.
   */
  profileUsername: z.string().nullable().optional().default(null),
});

export const blogPublicCountsSchema = z.object({
  likes: z.number().optional().default(0),
  dislikes: z.number().optional().default(0),
  comments: z.number().optional().default(0),
  // Batch 2-A additive projection fields (Worker projection.ts counts.views).
  views: z.number().optional(),
  uniqueViews: z.number().optional(),
});

export const blogPublicSourceSchema = z.object({
  title: z.string(),
  url: z.string().min(1),
});

/** Full public post — BlogPostProjection-ish per the Track B contract. */
const blogPublicPostObjectSchema = z.object({
  /** Post uuid — used by the realtime comment channel's post_id filter. */
  id: z.string().nullable().optional().default(null),
  slug: z.string().optional().default(''),
  title: z.string(),
  excerpt: z.string().nullable().optional().default(null),
  html: z.string(),
  author: blogPublicAuthorSchema.nullable().optional().default(null),
  publishedAt: z.string().nullable().optional().default(null),
  images: z.array(blogPublicImageSchema).optional().default([]),
  sources: z.array(blogPublicSourceSchema).optional().default([]),
  /**
   * Post tags (P2) — {slug,name}[]. Additive: the reader's "Related reads"
   * end-cap reads the first tag to fetch topically-related posts. `.catch([])`
   * so a malformed/absent tag list from an older Worker degrades to `[]`
   * (the block hides) instead of rejecting the whole post projection.
   */
  tags: z.array(blogTagSchema).catch([]).default([]),
  counts: blogPublicCountsSchema.optional().default({ likes: 0, dislikes: 0, comments: 0 }),
  /**
   * Total views (view-beacon spec §3b) — flushed from KV on a cron, so the
   * field may lag or be absent entirely until the backend slice ships.
   * Tolerate absence: null hides the meta-line segment.
   */
  viewCount: z.number().nullable().optional().default(null),
  /**
   * Read time in minutes from the backend (computed from the FULL word count).
   * Preferred over the client estimate — on a locked/teaser post the reader
   * only has the server-truncated teaser HTML, which understates the real read
   * time. Tolerated absent (older Worker) → the reader falls back to estimating
   * from the rendered HTML.
   */
  readMinutes: z.number().nullable().optional().default(null),
  /**
   * Post visibility (`public` | `unlisted` | `teaser` | `members` | `private`).
   * Tolerated absent so posts without the field render without a badge. Drives
   * the reader's "Members" badge + the locked-teaser sign-in CTA.
   */
  visibility: z.string().nullable().optional().default(null),
  /**
   * Members gate. `true` when the Worker returned the TEASER to an anonymous
   * reader of a members-only post (full content withheld); `false`/absent when
   * the reader is entitled to the full post. Feature-detected — when the Worker
   * doesn't send it yet, the reader infers the lock from `visibility` + the
   * Clerk session, degrading to today's teaser without errors.
   */
  locked: z.boolean().nullable().optional().default(null),
  /**
   * Server-truncated body marker (visibility-fix 2026-07-20). `true` when the
   * Worker returned the ~22% teaser of a gated (`teaser`/`members`) post to a
   * signed-out reader — the reader must show the sign-in gate and treat
   * `html` as partial. Absent on full projections and older Workers (which
   * instead surface the lock via `visibility` + session inference).
   */
  teaser: z.boolean().nullable().optional().default(null),
  /**
   * The signed-in viewer's own bookmark edge on this post (blog bookmarks /
   * save-for-later). Present ONLY for authenticated requests — the Worker omits
   * it for anonymous readers, so zod would strip the unknown key without this
   * declaration. Defaults false so the reader's Save button seeds "not saved"
   * when absent (anonymous, or an older Worker that predates bookmarks).
   */
  viewerBookmarked: z.boolean().optional().default(false),
  seo: z
    .object({
      title: z.string().nullable().optional().default(null),
      description: z.string().nullable().optional().default(null),
      canonicalUrl: z.string().nullable().optional().default(null),
      /**
       * FAQPage source. The Worker's public projection (toBlogPostProjection →
       * seo.faq) carries `{q,a}[]` (null/absent when the post has no FAQ). Zod
       * strips unknown keys, so this MUST be declared for the reader to receive
       * it; tolerated absent so an older/FAQ-less post degrades to no section.
       */
      faq: z
        .array(z.object({ q: z.string(), a: z.string() }))
        .nullable()
        .optional()
        .default(null),
    })
    .nullable()
    .optional()
    .default(null),
  /**
   * Chosen appearance (P3). The Worker page bakes tokens into its own HTML;
   * the SPA `/blog/:slug` route applies the theme client-side. `presentation`
   * carries the chosen ids (still used for the LAYOUT approximation);
   * `presentationCss` is the authoritative, server-sanitized CSS custom-property
   * block the Worker bakes at publish (same one its HTML page inlines). The SPA
   * reader inlines THAT — scoped to the reader container — instead of pulling
   * the ~59KB theme registry into the reader chunk (B3-B). Tolerated absent so
   * the reader degrades gracefully (default look) before B3-A ships it.
   */
  presentation: blogPresentationSchema.nullable().optional().default(null),
  presentationCss: z.string().nullable().optional().default(null),
  /**
   * Google-fonts stylesheet URL (css2) the Worker resolves from the chosen
   * font override. Non-null → the reader injects `<link rel="stylesheet">` +
   * preconnects; the font-family CSS itself rides inside `presentationCss`
   * (server-sanitized). Tolerated absent (no override / pre-fonts backend).
   */
  fontsHref: z.string().nullable().optional().default(null),
});

/**
 * The live Worker projection carries views at `counts.views` (the frozen
 * contracts.ts shape, additively extended in Batch 2-A) — hoist it to the
 * `viewCount` field this page renders. A top-level `viewCount` (the earlier
 * draft contract) still wins when present.
 */
export const blogPublicPostSchema = z.preprocess((v) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const counts = o.counts;
    if (o.viewCount === undefined && counts && typeof counts === 'object' && !Array.isArray(counts)) {
      const views = (counts as Record<string, unknown>).views;
      if (typeof views === 'number') return { ...o, viewCount: views };
    }
  }
  return v;
}, blogPublicPostObjectSchema);

export type BlogPublicPost = z.infer<typeof blogPublicPostObjectSchema>;

export function parseBlogPublicPost(v: unknown): BlogPublicPost | null {
  const r = blogPublicPostSchema.safeParse(v);
  return r.success ? r.data : null;
}

/** Card projection for the /blog index grid. */
export const blogPublicCardSchema = z.object({
  slug: z.string().min(1),
  title: z.string(),
  excerpt: z.string().nullable().optional().default(null),
  author: blogPublicAuthorSchema.nullable().optional().default(null),
  publishedAt: z.string().nullable().optional().default(null),
  images: z.array(blogPublicImageSchema).optional().default([]),
  counts: blogPublicCountsSchema.optional().default({ likes: 0, dislikes: 0, comments: 0 }),
  /**
   * Additive Track C2 fields — tolerated absent so the index degrades before
   * Track B ships them. `readMinutes` drives the read-time chip; `visibility`
   * surfaces the "Teaser" badge when a post is a paywalled preview.
   */
  readMinutes: z.number().nullable().optional().default(null),
  visibility: z.string().nullable().optional().default(null),
  /**
   * Author identity for the card's author chip → author page (Pillar 2 §4).
   * `authorUsername` links to `/blog/author/:username`; `authorPostCount`
   * renders the "N posts" pill. Tolerated absent so cards degrade before the
   * backend ships them (chip falls back to the embedded `author.username`).
   */
  authorUsername: z.string().nullable().optional().default(null),
  authorPostCount: z.number().nullable().optional().default(null),
});

export type BlogPublicCard = z.infer<typeof blogPublicCardSchema>;

export function parseBlogPublicCard(v: unknown): BlogPublicCard | null {
  const r = blogPublicCardSchema.safeParse(v);
  return r.success ? r.data : null;
}

/**
 * Unwrap a public blog LIST envelope, tolerating both server shapes.
 *
 * The Worker returns the keyset list as `{ success, data: Card[], nextCursor }`
 * — the cursor is a SIBLING of `data`, not inside it. An earlier reader assumed
 * `{ data: { items, nextCursor } }` and read `.items` off the array, which is
 * always `undefined` → every hub and tag page rendered "No posts published yet"
 * while the API was returning posts correctly. Accept either shape (and a bare
 * top-level array) so the reader can't silently swallow a live list again.
 */
export function unwrapBlogList(body: unknown): { items: unknown[]; nextCursor: string | null; tagName: string | null } {
  const root = (body ?? {}) as Record<string, unknown>;
  const data = root.data;
  const nested = (data && !Array.isArray(data) && typeof data === 'object' ? data : {}) as Record<string, unknown>;

  // Three list key names are in play across the public endpoints:
  //   /api/blog/public          → { data: Card[],                nextCursor }
  //   /api/blog/public/tag/:slug→ { data: { tag, posts: Card[] }, nextCursor }
  //   (nested legacy)           → { data: { items, nextCursor } }
  // Accept all of them plus a bare top-level array.
  const firstArray = (...cands: unknown[]): unknown[] | null => {
    for (const c of cands) if (Array.isArray(c)) return c;
    return null;
  };
  const items =
    firstArray(data, nested.items, nested.posts, root.items, root.posts, body) ?? [];

  // Cursor may sit beside `data` (current) or inside it (nested shape).
  const cursor = [root.nextCursor, nested.nextCursor].find(
    (c): c is string => typeof c === 'string' && c !== '',
  );

  const tagSource = (nested.tag ?? root.tag) as { name?: unknown } | undefined;
  const tagName = typeof tagSource?.name === 'string' ? tagSource.name : null;

  return { items, nextCursor: cursor ?? null, tagName };
}
