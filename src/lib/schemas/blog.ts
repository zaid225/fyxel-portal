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
// Response guards (the page validates outputs.data with these before render)
// ---------------------------------------------------------------------------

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
 * Assemble the final markdown draft: `# title` then each written section in
 * OUTLINE order (skipping any section that has no markdown yet — e.g. after an
 * aborted write run).
 */
export function assembleDraftMarkdown(
  outline: BlogOutlineResult,
  sectionsMarkdown: Record<string, string>,
): string {
  const parts: string[] = [`# ${outline.title.trim()}`];
  for (const section of outline.sections) {
    const md = sectionsMarkdown[section.id];
    if (md && md.trim()) parts.push(md.trim());
  }
  return parts.join('\n\n');
}
