/**
 * purpose-resolver.ts — Derive engine settings from the single `purpose` field.
 *
 * WHY
 * The Advanced panel (register, tone, strength, dialect) is 4 controls that
 * almost never change the outcome. Every visible dropdown is an implicit promise
 * that tuning it will help; when the result disappoints, that promise quietly
 * blames the writer. This module makes `purpose` the one control the UI shows,
 * and derives the rest.
 *
 * NOT DELETED — DERIVED. Every field remains an explicit API override. Power
 * users and internal tooling keep full control; the UI just stops asking.
 *
 * REGISTER IS LOAD-BEARING. It filters donor retrieval. A wrong-register donor
 * both reads wrong AND forces larger edits, which drops the Levenshtein ratio
 * that CENTO's graft gate depends on. Get this mapping wrong and graft quality
 * degrades silently.
 *
 * MIRRORED FILE — keep byte-identical with its twin, the same way SYSTEM_PROMPTS
 * is mirrored between the Worker and the portal:
 *   nexvert-portal/src/lib/purpose-resolver.ts                     (labels + ordering)
 *   node-processor-app/apps/api/src/humanize/purpose-resolver.ts  (the mapping)
 */

export type Purpose =
  | 'general' | 'essay' | 'academic' | 'business' | 'marketing' | 'email'
  | 'blog' | 'cover_letter' | 'legal' | 'report' | 'story' | 'social_post';

export type Register = 'academic' | 'web' | 'casual';
export type Tone = 'academic' | 'professional' | 'conversational' | 'social' | 'simple';
export type Strength = 'light' | 'balanced' | 'enhanced';

export interface ResolvedSettings {
  register: Register;
  tone: Tone;
  strength: Strength;
  /** True when the caller supplied nothing and we fell back to detection. */
  autoTone: boolean;
}

/**
 * Purpose → register. Drives corpus donor filtering.
 *
 * academic — formal, edited, citation-bearing prose
 * web      — professional but not scholarly; the broad middle
 * casual   — personal address, first/second person, conversational rhythm
 */
const PURPOSE_REGISTER: Record<Purpose, Register> = {
  academic: 'academic',
  essay: 'academic',
  report: 'academic',
  legal: 'academic',

  general: 'web',
  business: 'web',
  marketing: 'web',
  blog: 'web',

  email: 'casual',
  cover_letter: 'casual',
  story: 'casual',
  social_post: 'casual',
};

/**
 * Purpose → tone. Overrides source-matching to write for a stated audience.
 * Facts are preserved regardless; tone shapes phrasing only.
 */
const PURPOSE_TONE: Record<Purpose, Tone> = {
  academic: 'academic',
  essay: 'academic',
  report: 'professional',
  legal: 'professional',
  business: 'professional',
  cover_letter: 'professional',

  general: 'simple',
  marketing: 'conversational',
  blog: 'conversational',
  email: 'conversational',
  story: 'conversational',

  social_post: 'social',
};

/**
 * Purpose → strength. Conservative by default.
 *
 * `light` for purposes where phrasing is legally or professionally load-bearing
 * — a legal document's defined terms and a cover letter's specific claims should
 * move as little as possible. `balanced` everywhere else. Nothing maps to
 * `enhanced`: that path widens the meaning gate to 0.58 and the length band to
 * 2.3x, which is too loose to hand someone by default.
 */
const PURPOSE_STRENGTH: Record<Purpose, Strength> = {
  legal: 'light',
  cover_letter: 'light',
  academic: 'light',

  essay: 'balanced',
  report: 'balanced',
  business: 'balanced',
  general: 'balanced',
  marketing: 'balanced',
  blog: 'balanced',
  email: 'balanced',
  story: 'balanced',
  social_post: 'balanced',
};

export interface ResolveInput {
  purpose?: Purpose;
  /** Explicit overrides. Any supplied value wins over the derived one. */
  register?: Register;
  tone?: Tone;
  strength?: Strength;
}

/**
 * Resolve engine settings. Explicit values always win; anything missing is
 * derived from purpose; anything still missing falls back to a safe default.
 */
export function resolveSettings(input: ResolveInput): ResolvedSettings {
  const purpose = input.purpose ?? 'general';

  return {
    register: input.register ?? PURPOSE_REGISTER[purpose] ?? 'web',
    tone: input.tone ?? PURPOSE_TONE[purpose] ?? 'simple',
    strength: input.strength ?? PURPOSE_STRENGTH[purpose] ?? 'balanced',
    autoTone: input.tone === undefined && input.purpose === undefined,
  };
}

/** UI labels. Sentence case, plain nouns, no marketing language. */
export const PURPOSE_LABELS: Record<Purpose, string> = {
  general: 'General',
  academic: 'Academic paper',
  essay: 'Essay',
  report: 'Report',
  business: 'Business writing',
  marketing: 'Marketing copy',
  blog: 'Blog post',
  email: 'Email',
  cover_letter: 'Cover letter',
  legal: 'Legal document',
  story: 'Story',
  social_post: 'Social post',
};

/** Display order: most common first, not alphabetical. */
export const PURPOSE_ORDER: Purpose[] = [
  'general', 'essay', 'academic', 'report', 'business',
  'email', 'cover_letter', 'blog', 'marketing', 'story',
  'social_post', 'legal',
];
