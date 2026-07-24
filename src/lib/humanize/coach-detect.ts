// coach-detect.ts — CLIENT-SIDE, deterministic AI-fingerprint detector for the Humanizer's
// "Coach" mode. NO network, NO LLM, NO cost. Pure functions (unit-testable) that split a draft into
// sentences and, per sentence, report the AI "tells" a detector reads — so the USER can rewrite those
// spots in their own words. The detector finds the spots; the human does the writing.
//
// This is a faithful browser port of `fyxel-processor/apps/api/scripts/humanize-coach.ts` and the word
// lists in that repo's `src/humanize/rewrite-rules.ts` (BANNED_AI_WORDS, AI_CLICHE_PHRASES,
// HEDGE_PHRASES) + `src/humanize/ai-isms.ts` (AI_ISM_WORDS, AI_ISM_PHRASES, AI_ISM_HEDGES). The two
// repos are separate, so the arrays are DUPLICATED here on purpose — do not try to import across repos.
// If the source lists grow, mirror the additions here.
//
// HONESTY CONTRACT (shared with GuidedRewritePanel): nothing here predicts a detector score or claims
// to "bypass" detection. It surfaces linguistic tells so the writer can make each flagged sentence
// genuinely their own — the only thing that reads as human, because it is.

/** Case-insensitive dedupe preserving first-seen order (mirrors rewrite-rules.ts `uniqLower`). */
function uniqLower(arr: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of arr) {
    const k = s.toLowerCase().trim();
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out;
}

// --- Single words with a strong AI-overuse signature (ai-isms.ts AI_ISM_WORDS) ---
const AI_ISM_WORDS: string[] = [
  'elevate', 'unlock', 'unleash', 'empower', 'revolutionize', 'spearhead', 'catalyze',
  'galvanize', 'supercharge', 'propel', 'bolster', 'usher', 'redefine', 'reimagine',
  'democratize', 'illuminate', 'epitomize', 'exemplify', 'augment', 'curate', 'ideate',
  'unparalleled', 'unwavering', 'groundbreaking', 'holistic', 'top-notch', 'world-class',
  'best-in-class', 'unrivaled', 'quintessential', 'bespoke', 'unprecedented',
  'state-of-the-art', 'next-generation', 'all-encompassing', 'ever-growing', 'game-changing',
  'cornerstone', 'powerhouse', 'gateway', 'springboard', 'bedrock', 'nexus', 'paradigm',
  'plethora', 'myriad', 'forefront', 'epitome', 'culmination', 'hallmark', 'goldmine',
  'aforementioned',
  'actionable', 'resonate', 'resonates', 'seamlessly', 'effortlessly', 'holistically',
  'synergistic', 'turnkey', 'trailblazing', 'underpin', 'unravel', 'captivating',
  'visionary', 'pioneering', 'commendable', 'accentuate', 'garner', 'frictionless',
  'mission-critical', 'next-gen', 'disruptive', 'leading-edge', 'synergize', 'cloud-native',
  'future-proof', 'results-driven', 'machine-first', 'paradigm-shifting', 'ai-powered',
  'hyper-personalized', 'plug-and-play', 'always-on',
  'arena', 'arsenal', 'bombard', 'catapult', 'cadence', 'nimble', 'nugget', 'skyrocket',
  'stellar', 'turbocharge', 'unveil', 'marvelous', 'scrappy', 'formidable',
  'endeavor', 'stakeholders', 'invaluable',
];

// --- Multi-word AI cliches / openers (ai-isms.ts AI_ISM_PHRASES) ---
const AI_ISM_PHRASES: string[] = [
  'at its core', 'look no further', 'unlock the potential', 'unlock the power', 'unlock a world',
  'take it to the next level', 'shed light on', 'pave the way', 'harness the power', 'the power of',
  'in the world of', 'a wide array of', 'a wide range of', 'stands as a testament',
  'more than just', 'rest assured', 'the bottom line', 'it goes without saying', 'deep dive',
  'dive deep', "let's explore", 'picture this', 'imagine a world', 'in an era', 'in an increasingly',
  'now more than ever', 'make no mistake', 'one thing is clear', 'the reality is',
  'revolutionize the way', 'transform the way', 'change the way we', 'at the forefront of',
  'in the ever-evolving', 'the ever-changing', "it's no secret that", 'the key takeaway',
  'from novice to expert', 'the digital landscape', 'in the age of',
  'valuable insight', 'left an indelible mark', 'indelible mark', 'a stark reminder',
  'a nuanced understanding', 'the complex interplay', 'an unwavering commitment',
  'underscore the importance', 'underscore the need', 'a pivotal moment', 'mark a turning point',
  'gain a deeper understanding', 'the transformative power', 'the relentless pursuit',
  'a multi-faceted approach', 'far-reaching implications', 'a comprehensive framework',
  'framework for understanding', 'a delicate balance', 'laid the groundwork',
  'a significant step forward', 'leave a lasting', 'a unique blend', 'loom large',
  'address the root cause', 'a significant milestone', 'the journey begins', 'the path ahead',
  'raise an important question', 'a comprehensive understanding', 'significant role in shaping',
  'continue to inspire', 'a profound implication',
  'objective study aimed', 'despite facing challenges', 'research needed to understand',
];

// --- Hedging / "AI-assistant voice" phrases (ai-isms.ts AI_ISM_HEDGES) ---
const AI_ISM_HEDGES: string[] = [
  "it's worth mentioning", 'it is crucial to note', 'keep in mind that', "it's essential to note",
  'it is interesting to note', 'as previously mentioned', 'in essence', 'it is important to remember',
  "it's important to understand", 'one could argue that', "it's safe to say", 'it is no exaggeration',
  'it can be argued', 'one might suggest', "it's generally considered", 'it is generally considered',
  'one may argue', 'it is imperative', 'this suggests that', 'it is evident that',
  'it can be seen that', 'pertaining to', 'therein lies', 'be advised', 'notwithstanding',
];

/** Predictable AI single words (rewrite-rules.ts BANNED_AI_WORDS — core set + AI_ISM_WORDS). */
export const BANNED_AI_WORDS = uniqLower([
  'delve', 'leverage', 'utilize', 'harness', 'streamline', 'underscore', 'foster',
  'facilitate', 'embark', 'underpins',
  'pivotal', 'robust', 'innovative', 'seamless', 'cutting-edge', 'comprehensive',
  'multifaceted', 'nuanced', 'vibrant', 'ever-evolving', 'boundless', 'meticulous',
  'paramount', 'transformative',
  'tapestry', 'realm', 'landscape', 'synergy', 'beacon',
  'moreover', 'furthermore', 'notably', 'crucial',
  'elevate', 'unlock', 'unleash', 'empower', 'spearhead', 'revolutionize', 'amplify',
  'supercharge', 'turbocharge', 'actualize', 'ideate', 'catalyze', 'galvanize',
  'unparalleled', 'unwavering', 'holistic', 'bespoke', 'intricate', 'invaluable',
  'versatile', 'state-of-the-art', 'best-in-class', 'world-class', 'next-generation',
  'groundbreaking', 'top-notch', 'unrivaled', 'peerless',
  'plethora', 'cornerstone', 'forefront', 'paradigm', 'ecosystem', 'powerhouse',
  'boasts', 'encompass', 'endeavor', 'myriad', 'showcase', 'cultivate', 'unveil', 'redefine',
  'reimagine', 'embody', 'epitomize', 'exemplify', 'culminate', 'underpin', 'resonate',
  'seamlessly', 'effortlessly', 'undoubtedly', 'remarkably', 'intricately', 'aptly',
  'fostering', 'harnessing', 'empowering', 'evolving', 'delving',
  ...AI_ISM_WORDS,
]);

/** Multi-word AI cliches & opener phrases (rewrite-rules.ts AI_CLICHE_PHRASES — core + AI_ISM_PHRASES). */
export const AI_CLICHE_PHRASES = uniqLower([
  "in today's fast-paced world", "in today's digital age", 'in the fast-paced world',
  'ever-evolving landscape', 'ever-changing world', 'rapidly changing world',
  'gone are the days', 'as technology continues to evolve', 'at the end of the day',
  'navigating the complex', 'navigating the complexities', 'navigate the landscape',
  'in the realm of', 'embark on a journey', "let's dive in", 'buckle up',
  'game changer', 'game-changing', 'designed to enhance', 'in conclusion', 'in summary',
  'treasure trove', 'a myriad of', 'testament to', 'plays a crucial role',
  'plays a vital role', 'when it comes to',
  'stands as a testament', 'pushing the boundaries', 'unlock the potential',
  'unleash the power', 'take it to the next level', "it's worth noting",
  'it is worth noting', 'needless to say', 'rest assured', 'look no further',
  'the world of', 'in the world of', 'the bottom line', 'first and foremost',
  'dive into', 'dive deep', 'deep dive', 'at its core', 'in essence', 'pave the way',
  'shed light on', 'the key takeaway', 'in a world where', 'when it comes down to',
  'in the digital age', 'more than just', 'plays a pivotal role', 'a game-changer',
  ...AI_ISM_PHRASES,
]);

/** High-precision hedging / "AI assistant" phrases (rewrite-rules.ts HEDGE_PHRASES — core + AI_ISM_HEDGES). */
export const HEDGE_PHRASES = uniqLower([
  'it is important to note', "it's important to note", 'it is worth noting',
  "it's worth noting", 'it is worth mentioning', 'it should be noted', 'needless to say',
  'that being said', 'as we can see', "that's a great question", 'i hope this helps',
  ...AI_ISM_HEDGES,
]);

// ---------------------------------------------------------------------------
// Compiled matchers (built once, module-scope)
// ---------------------------------------------------------------------------

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const WORD_MATCHERS: { word: string; re: RegExp }[] = BANNED_AI_WORDS.map((word) => ({
  word,
  re: new RegExp(`\\b${escapeRe(word)}\\b`, 'i'),
}));

// Phrases are matched as case-insensitive SUBSTRINGS (mirrors countAiWordTells): AI_CLICHE_PHRASES
// already folds in AI_ISM_PHRASES, and HEDGE_PHRASES already folds in AI_ISM_HEDGES.
const PHRASE_LIST: string[] = uniqLower([...AI_CLICHE_PHRASES, ...HEDGE_PHRASES]);

// --- Structural / stylistic fingerprints (verbatim from humanize-coach.ts) ---
const FIRST_PERSON = /\b(i|i'?m|i'?ve|my|me|we|we'?ve|our|us)\b/i;
const CONCRETE =
  /\b\d|\$|%|"|'\w|\b(yesterday|today|last week|this morning|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
const GENERIC_OPENER =
  /^\s*(this|it is|there are|there is|in today's|in the world of|when it comes to|one of the|as (a|an)|with the|to (ensure|reclaim|maintain|achieve))\b/i;
const RULE_OF_THREE = /\b[\w-]+,\s+[\w-]+,?\s+and\s+[\w-]+\b/i;
const NEGATION_PARALLEL = /\bnot (just|only|merely)\b[^.?!]*\b(but|it'?s|they'?re)\b/i;
const PARTICIPIAL_TAIL =
  /,\s+(making|shaping|highlighting|reflecting|ensuring|enabling|allowing|providing|helping|preventing|creating|driving)\b/i;
const HEDGE =
  /\b(it is (important|worth) (to note|noting)|generally|typically|in order to|plays a (pivotal|crucial|key|vital) role)\b/i;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** The distinct fingerprint categories a sentence can trip. Stable — used for i18n keys + React keys. */
export type CoachReasonKind =
  | 'ai_words'
  | 'impersonal'
  | 'generic_opener'
  | 'rule_of_three'
  | 'negation_parallel'
  | 'participial_tail'
  | 'hedge';

export interface CoachReason {
  kind: CoachReasonKind;
  /** For `ai_words`: the specific banned words/phrases that matched (already lower-cased). */
  matched?: string[];
}

export interface CoachSentence {
  /** Position in the original draft (0-based). */
  index: number;
  /** The sentence text (trimmed). */
  text: string;
  /** Every fingerprint this sentence trips; empty when it reads clean. */
  reasons: CoachReason[];
  /** True when `reasons.length > 0`. */
  flagged: boolean;
}

/**
 * Split text into sentences exactly as the reference pipeline does: collapse whitespace, then split on
 * sentence-final punctuation followed by a space (lookbehind keeps the punctuation on the sentence).
 */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Return the banned AI words + cliche/hedge phrases found in a sentence (mirrors countAiWordTells). */
export function matchAiWords(sentence: string): string[] {
  const matched: string[] = [];
  for (const { word, re } of WORD_MATCHERS) {
    if (re.test(sentence)) matched.push(word);
  }
  const lower = sentence.toLowerCase();
  for (const phrase of PHRASE_LIST) {
    if (lower.includes(phrase)) matched.push(phrase);
  }
  return matched;
}

/**
 * Compute every AI-fingerprint reason for a single sentence. Pure and deterministic — the same input
 * always yields the same reasons. A sentence with zero reasons reads clean.
 */
export function detectReasons(sentence: string): CoachReason[] {
  const reasons: CoachReason[] = [];

  const aiWords = matchAiWords(sentence);
  if (aiWords.length > 0) reasons.push({ kind: 'ai_words', matched: aiWords });

  // Impersonal: no first-person voice AND no concrete specific (number, quote, %, or a date word).
  if (!FIRST_PERSON.test(sentence) && !CONCRETE.test(sentence)) {
    reasons.push({ kind: 'impersonal' });
  }
  if (GENERIC_OPENER.test(sentence)) reasons.push({ kind: 'generic_opener' });
  if (RULE_OF_THREE.test(sentence)) reasons.push({ kind: 'rule_of_three' });
  if (NEGATION_PARALLEL.test(sentence)) reasons.push({ kind: 'negation_parallel' });
  if (PARTICIPIAL_TAIL.test(sentence)) reasons.push({ kind: 'participial_tail' });
  if (HEDGE.test(sentence)) reasons.push({ kind: 'hedge' });

  return reasons;
}

/** Analyze a whole draft: split into sentences and fingerprint each. */
export function analyzeText(text: string): CoachSentence[] {
  return splitSentences(text).map((sentence, index) => {
    const reasons = detectReasons(sentence);
    return { index, text: sentence, reasons, flagged: reasons.length > 0 };
  });
}

/** Convenience: does this sentence trip any fingerprint? Used for the live per-sentence re-check. */
export function isFlagged(sentence: string): boolean {
  return detectReasons(sentence).length > 0;
}
