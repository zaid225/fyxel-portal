// Blog content-type registry (Pillar 2) — the 16 FROZEN content-type ids, each
// mapped to a display group, a schema.org structured-data type (the AEO signal
// the packager emits), and i18n key suffixes for its name + one-line "what it
// optimizes for" hint. IDs are the single source of truth shared with the
// Worker (P2-A), which owns the outline pattern + writer constraints per id.
//
// Names/hints are i18n keys resolved by the picker via `t('blog_writer.<key>')`
// — never hardcoded reader copy here (the defaults are dev fallbacks only).

import { BLOG_CONTENT_TYPE_IDS, type BlogContentType } from '@/lib/schemas/blog';

/** schema.org @type the AEO packager emits for a content type. */
export type BlogSchemaOrgType =
  | 'HowTo'
  | 'ItemList'
  | 'FAQPage'
  | 'Review'
  | 'NewsArticle'
  | 'DefinedTerm'
  | 'Article';

/** Grouping buckets for the grouped content-type <Select>. */
export type BlogContentTypeGroup =
  | 'howto'
  | 'lists'
  | 'compare'
  | 'reference'
  | 'stories';

export interface BlogContentTypeDef {
  id: BlogContentType;
  group: BlogContentTypeGroup;
  /** schema.org @type this content type advertises to answer/search engines. */
  schemaType: BlogSchemaOrgType;
  /** True for the AEO definition-first archetype (glossary / "what is X"). */
  definitionFirst?: boolean;
  /** i18n key suffix under `blog_writer.ct_*` for the label. */
  nameKey: string;
  defaultName: string;
  /** i18n key suffix for the one-line "optimizes for" hint. */
  hintKey: string;
  defaultHint: string;
}

export const BLOG_CONTENT_TYPES: readonly BlogContentTypeDef[] = [
  {
    id: 'how-to',
    group: 'howto',
    schemaType: 'HowTo',
    nameKey: 'ct_how_to_name',
    defaultName: 'How-to',
    hintKey: 'ct_how_to_hint',
    defaultHint: 'Step-by-step instructions — wins HowTo rich results and voice answers.',
  },
  {
    id: 'tutorial',
    group: 'howto',
    schemaType: 'HowTo',
    nameKey: 'ct_tutorial_name',
    defaultName: 'Tutorial',
    hintKey: 'ct_tutorial_hint',
    defaultHint: 'Hands-on walkthrough with examples — great for "how do I…" searches.',
  },
  {
    id: 'checklist',
    group: 'howto',
    schemaType: 'HowTo',
    nameKey: 'ct_checklist_name',
    defaultName: 'Checklist',
    hintKey: 'ct_checklist_hint',
    defaultHint: 'Actionable task list — skimmable and easy for AI engines to lift.',
  },
  {
    id: 'listicle',
    group: 'lists',
    schemaType: 'ItemList',
    nameKey: 'ct_listicle_name',
    defaultName: 'Listicle',
    hintKey: 'ct_listicle_hint',
    defaultHint: 'Ranked or numbered list — earns ItemList markup and "best of" queries.',
  },
  {
    id: 'roundup',
    group: 'lists',
    schemaType: 'ItemList',
    nameKey: 'ct_roundup_name',
    defaultName: 'Roundup',
    hintKey: 'ct_roundup_hint',
    defaultHint: 'Curated alternatives or picks — targets "top tools / alternatives" intent.',
  },
  {
    id: 'comparison',
    group: 'compare',
    schemaType: 'Article',
    nameKey: 'ct_comparison_name',
    defaultName: 'Comparison',
    hintKey: 'ct_comparison_hint',
    defaultHint: 'X vs Y breakdown — captures high-intent "which is better" searches.',
  },
  {
    id: 'review',
    group: 'compare',
    schemaType: 'Review',
    nameKey: 'ct_review_name',
    defaultName: 'Review',
    hintKey: 'ct_review_hint',
    defaultHint: 'Verdict on one thing — emits Review markup with a rating signal.',
  },
  {
    id: 'guide',
    group: 'reference',
    schemaType: 'Article',
    nameKey: 'ct_guide_name',
    defaultName: 'Ultimate guide',
    hintKey: 'ct_guide_hint',
    defaultHint: 'Comprehensive pillar page — builds topical authority across a subject.',
  },
  {
    id: 'glossary',
    group: 'reference',
    schemaType: 'DefinedTerm',
    definitionFirst: true,
    nameKey: 'ct_glossary_name',
    defaultName: 'Glossary / "What is X"',
    hintKey: 'ct_glossary_hint',
    defaultHint: 'Definition-first — the classic AEO archetype for "what is…" answers.',
  },
  {
    id: 'explainer',
    group: 'reference',
    schemaType: 'Article',
    nameKey: 'ct_explainer_name',
    defaultName: 'Explainer',
    hintKey: 'ct_explainer_hint',
    defaultHint: 'Plain-language deep explanation — strong for AI-overview citations.',
  },
  {
    id: 'faq',
    group: 'reference',
    schemaType: 'FAQPage',
    nameKey: 'ct_faq_name',
    defaultName: 'FAQ hub',
    hintKey: 'ct_faq_hint',
    defaultHint: 'Question-and-answer format — maximal FAQPage markup for answer engines.',
  },
  {
    id: 'case-study',
    group: 'stories',
    schemaType: 'Article',
    nameKey: 'ct_case_study_name',
    defaultName: 'Case study',
    hintKey: 'ct_case_study_hint',
    defaultHint: 'Real results with data — builds E-E-A-T and conversion trust.',
  },
  {
    id: 'opinion',
    group: 'stories',
    schemaType: 'Article',
    nameKey: 'ct_opinion_name',
    defaultName: 'Opinion',
    hintKey: 'ct_opinion_hint',
    defaultHint: 'Thought leadership take — differentiates with a distinct point of view.',
  },
  {
    id: 'news',
    group: 'stories',
    schemaType: 'NewsArticle',
    nameKey: 'ct_news_name',
    defaultName: 'News / trend',
    hintKey: 'ct_news_hint',
    defaultHint: 'Timely analysis — emits NewsArticle markup and freshness signals.',
  },
  {
    id: 'interview',
    group: 'stories',
    schemaType: 'Article',
    nameKey: 'ct_interview_name',
    defaultName: 'Interview / Q&A',
    hintKey: 'ct_interview_hint',
    defaultHint: 'Question-led conversation — quotable passages AI engines love to cite.',
  },
  {
    id: 'story',
    group: 'stories',
    schemaType: 'Article',
    nameKey: 'ct_story_name',
    defaultName: 'Story',
    hintKey: 'ct_story_hint',
    defaultHint: 'Narrative-driven piece — memorable, shareable, brand-building.',
  },
];

/** Display order of the groups + their label key. */
export const BLOG_CONTENT_TYPE_GROUPS: readonly {
  id: BlogContentTypeGroup;
  labelKey: string;
  defaultLabel: string;
}[] = [
  { id: 'howto', labelKey: 'ct_group_howto', defaultLabel: 'How-to & tutorials' },
  { id: 'lists', labelKey: 'ct_group_lists', defaultLabel: 'Lists & roundups' },
  { id: 'compare', labelKey: 'ct_group_compare', defaultLabel: 'Comparisons & reviews' },
  { id: 'reference', labelKey: 'ct_group_reference', defaultLabel: 'Guides & reference' },
  { id: 'stories', labelKey: 'ct_group_stories', defaultLabel: 'Stories & analysis' },
];

const CONTENT_TYPE_BY_ID = new Map<string, BlogContentTypeDef>(
  BLOG_CONTENT_TYPES.map((c) => [c.id, c]),
);

export function getBlogContentType(id: string | null | undefined): BlogContentTypeDef | undefined {
  if (!id) return undefined;
  return CONTENT_TYPE_BY_ID.get(id);
}

/** The schema.org @type the AEO packager emits for a content type (default Article). */
export function schemaTypeFor(id: string | null | undefined): BlogSchemaOrgType {
  return getBlogContentType(id)?.schemaType ?? 'Article';
}

// Dev-time invariant: the registry must cover exactly the frozen 16 ids.
if (import.meta.env?.DEV && BLOG_CONTENT_TYPES.length !== BLOG_CONTENT_TYPE_IDS.length) {
  // eslint-disable-next-line no-console
  console.warn(
    `[blog] content-type registry drift: ${BLOG_CONTENT_TYPES.length} defs vs ${BLOG_CONTENT_TYPE_IDS.length} frozen ids`,
  );
}
