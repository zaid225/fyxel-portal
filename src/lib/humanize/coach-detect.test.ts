import { describe, it, expect } from 'vitest';

import {
  splitSentences,
  matchAiWords,
  detectReasons,
  analyzeText,
  isFlagged,
  type CoachReasonKind,
} from './coach-detect';

const kinds = (sentence: string): CoachReasonKind[] => detectReasons(sentence).map((r) => r.kind);

describe('splitSentences', () => {
  it('splits on sentence-final punctuation and trims/collapses whitespace', () => {
    const out = splitSentences('First one.  Second one!\n\nThird one?');
    expect(out).toEqual(['First one.', 'Second one!', 'Third one?']);
  });

  it('drops empty fragments', () => {
    expect(splitSentences('   ')).toEqual([]);
  });
});

describe('matchAiWords', () => {
  it('matches a banned single word on a word boundary, case-insensitively', () => {
    expect(matchAiWords('We must Delve into this.')).toContain('delve');
  });

  it('matches a cliche phrase as a substring', () => {
    expect(matchAiWords('In the realm of software, things change.')).toContain('in the realm of');
  });

  it('returns nothing for plain human wording', () => {
    expect(matchAiWords('I fixed the leaky tap on Tuesday.')).toEqual([]);
  });
});

describe('detectReasons — flags a buzzword sentence', () => {
  it('flags AI vocabulary tells', () => {
    const reasons = detectReasons(
      'Our robust, cutting-edge platform will leverage synergy to elevate outcomes.',
    );
    const aiWords = reasons.find((r) => r.kind === 'ai_words');
    expect(aiWords).toBeDefined();
    expect(aiWords?.matched).toEqual(expect.arrayContaining(['robust', 'cutting-edge', 'leverage']));
    expect(isFlagged('Our robust, cutting-edge platform will leverage synergy to elevate outcomes.')).toBe(true);
  });
});

describe('detectReasons — flags an impersonal sentence', () => {
  it('flags a sentence with no first-person voice and no concrete detail', () => {
    expect(kinds('The system processes requests and returns responses.')).toContain('impersonal');
  });

  it('does NOT flag impersonal when a concrete number is present', () => {
    expect(kinds('The system handled 4,200 requests.')).not.toContain('impersonal');
  });

  it('does NOT flag impersonal when first-person voice is present', () => {
    expect(kinds('We rebuilt the queue over the weekend.')).not.toContain('impersonal');
  });
});

describe('detectReasons — structural fingerprints', () => {
  it('flags a generic AI opener', () => {
    expect(kinds('In the world of design, trends shift constantly.')).toContain('generic_opener');
  });

  it('flags a rule-of-three list', () => {
    expect(kinds('It is fast, reliable, and secure.')).toContain('rule_of_three');
  });

  it('flags the negation-parallelism shape', () => {
    expect(kinds("This is not just a tool, it's a movement.")).toContain('negation_parallel');
  });

  it('flags a participial "-ing" tail', () => {
    expect(kinds('The update shipped, driving load times down for everyone.')).toContain('participial_tail');
  });

  it('flags an AI hedge/filler phrase', () => {
    expect(kinds('It is important to note that results may vary.')).toContain('hedge');
  });
});

describe('detectReasons — passes a rough first-person sentence', () => {
  it('leaves a genuine, specific, first-person sentence unflagged', () => {
    const sentence = 'I spent Tuesday morning ripping out that old cron job because it kept dying at 3am.';
    expect(detectReasons(sentence)).toEqual([]);
    expect(isFlagged(sentence)).toBe(false);
  });
});

describe('live re-check — clears a flag after a good rewrite', () => {
  it('a flagged buzzword sentence becomes clean once rewritten in a personal, concrete voice', () => {
    const original = 'Our cutting-edge platform leverages synergy to elevate results.';
    expect(isFlagged(original)).toBe(true);

    const rewritten = 'I rebuilt our uploader last week and it now finishes a 2GB job in about 40 seconds.';
    expect(isFlagged(rewritten)).toBe(false);
    expect(detectReasons(rewritten)).toEqual([]);
  });
});

describe('analyzeText', () => {
  it('indexes sentences in order and marks flagged state per sentence', () => {
    const result = analyzeText(
      'I fixed the tap on Tuesday. Our robust platform will leverage synergy to elevate outcomes.',
    );
    expect(result).toHaveLength(2);
    expect(result[0]?.flagged).toBe(false);
    expect(result[0]?.index).toBe(0);
    expect(result[1]?.flagged).toBe(true);
    expect(result[1]?.index).toBe(1);
    expect(result[1]?.reasons.some((r) => r.kind === 'ai_words')).toBe(true);
  });
});
