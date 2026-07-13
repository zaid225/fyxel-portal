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

/** One image the user actually kept: its slot target + the chosen candidate. */
export interface IncludedBlogImage {
  sectionId: string | null;
  alt: string;
  image: BlogImage;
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
// ---------------------------------------------------------------------------

/**
 * One embedded image: hotlinked photo + the VISIBLE attribution caption the
 * Unsplash guidelines require ("Photo by {author} on Unsplash", both linked,
 * URLs already UTM-tagged by the backend). The alt stays DESCRIPTIVE (screen
 * readers); the caption carries the credit. Survives md/html export verbatim.
 */
function imageMarkdown(included: IncludedBlogImage): string {
  const alt = (included.alt || included.image.alt).replace(/[\[\]]/g, '');
  return `![${alt}](${included.image.url})\n\n*Photo by [${included.image.authorName}](${included.image.authorUrl}) on [Unsplash](${included.image.photoUrl})*`;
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
