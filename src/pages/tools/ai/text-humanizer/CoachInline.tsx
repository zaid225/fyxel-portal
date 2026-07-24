// CoachInline — the shared "rewrite the AI tells" surface. Given a block of text, it runs the
// client-side deterministic detector (coach-detect.ts), lists the flagged sentences with inline
// rewrite fields that re-check live, and assembles the user's version with a Copy button.
//
// Used in TWO places so the algorithm path and the coaching path are one flow, not two tabs:
//   1. CoachTab — the standalone "Find the AI tells" page mode (always visible, no collapsible).
//   2. HumanizedPanel — under the one-click algorithm output as "Make it yours — {n} AI tells left"
//      (collapsible, optional): the algorithm humanizes first, then the user polishes what's left.
//
// HONESTY CONTRACT: no predicted detector score, no "bypass/undetectable". Every signal describes an
// AI tell the writer may choose to fix — a coach, not a cloak.

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check, ChevronDown, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  analyzeText,
  detectReasons,
  type CoachReason,
  type CoachReasonKind,
  type CoachSentence,
} from '@/lib/humanize/coach-detect';

// English fallbacks for each fingerprint category. The `ai_words` reason appends the matched terms in
// the component (they are dynamic user-text, so they cannot live in a static i18n value).
const REASON_DEFAULTS: Record<CoachReasonKind, string> = {
  ai_words: 'AI buzzwords',
  impersonal: "Impersonal — no \"I/we\", no concrete detail",
  generic_opener: 'Generic AI opener',
  rule_of_three: 'Rule-of-three list (use two or four)',
  negation_parallel: "\"Not just X, it's Y\" shape",
  participial_tail: "Participial \"-ing\" tail — recast as a plain clause",
  hedge: 'AI hedge / filler phrase',
};

/** Longer "why this is flagged" guidance per category, shown in the reason tooltip. */
const REASON_WHY_DEFAULTS: Record<CoachReasonKind, string> = {
  ai_words:
    'These words appear far more often in AI writing than in human writing. Swap them for the plain word you would actually use.',
  impersonal:
    'It states a general fact with no first-person voice and nothing specific. Add a real detail, a number, or how it actually went for you.',
  generic_opener:
    'AI loves to open on the topic in the abstract. Start mid-thought, on a specific detail instead.',
  rule_of_three:
    'Grouping things in threes is a reflex AI overuses. Use two items, or four, or restructure the sentence.',
  negation_parallel:
    "\"It's not just X, it's Y\" is the single most recognizable AI sentence shape. Make the point plainly instead.",
  participial_tail:
    'Hanging an "-ing" phrase off the end (", shaping…", ", enabling…") is an AI habit. Split it into a separate plain clause.',
  hedge:
    'Polite hedging ("it is important to note", "generally") is the AI-assistant voice detectors fire on most. Cut it and say the thing directly.',
};

interface ReasonBadgeProps {
  reason: CoachReason;
}

function ReasonBadge({ reason }: ReasonBadgeProps) {
  const { t } = useTranslation('tools');
  const label = t(`text_humanizer.coach_reason_${reason.kind}`, {
    defaultValue: REASON_DEFAULTS[reason.kind],
  });
  const why = t(`text_humanizer.coach_why_${reason.kind}`, {
    defaultValue: REASON_WHY_DEFAULTS[reason.kind],
  });
  const text =
    reason.kind === 'ai_words' && reason.matched && reason.matched.length > 0
      ? `${label}: ${reason.matched.join(', ')}`
      : label;
  return (
    <Badge variant="secondary" className="font-normal" title={why}>
      {text}
    </Badge>
  );
}

interface FlaggedRowProps {
  sentence: CoachSentence;
  value: string;
  onChange: (index: number, value: string) => void;
}

// A single flagged sentence: its original text, the fingerprint chips, and an inline rewrite field that
// re-checks live. When the rewrite trips no more fingerprints, the row turns green ("cleared").
function FlaggedRow({ sentence, value, onChange }: FlaggedRowProps) {
  const { t } = useTranslation('tools');
  // Live re-check of the USER's rewrite — the delight moment: the fingerprint disappears as they make
  // it theirs. Empty entry → the row still reads as "to do" against the original flag.
  const stillFlagged = useMemo(() => {
    const entry = value.trim();
    if (entry === '') return true;
    return detectReasons(entry).length > 0;
  }, [value]);
  const liveReasons = useMemo(() => (value.trim() === '' ? [] : detectReasons(value)), [value]);
  const cleared = value.trim() !== '' && !stillFlagged;

  return (
    <Card
      className={cn(
        'border-l-4 transition-colors',
        cleared ? 'border-l-emerald-500' : 'border-l-amber-400 dark:border-l-amber-500',
      )}
      data-testid={`coach-row-${sentence.index}`}
    >
      <CardContent className="flex flex-col gap-3 pt-5">
        <p
          className={cn(
            'text-sm leading-relaxed',
            cleared ? 'text-muted-foreground line-through decoration-muted-foreground/40' : '',
          )}
        >
          {sentence.text}
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          {cleared ? (
            <Badge
              variant="outline"
              className="gap-1 border-emerald-500/40 font-normal text-emerald-700 dark:text-emerald-400"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {t('text_humanizer.coach_cleared', { defaultValue: 'Fingerprint cleared — this reads like you' })}
            </Badge>
          ) : (
            sentence.reasons.map((r, i) => <ReasonBadge key={`${r.kind}-${i}`} reason={r} />)
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`coach-entry-${sentence.index}`} className="sr-only">
            {t('text_humanizer.coach_entry_label', { defaultValue: 'Your rewrite of this sentence' })}
          </Label>
          <Textarea
            id={`coach-entry-${sentence.index}`}
            value={value}
            onChange={(e) => onChange(sentence.index, e.target.value)}
            placeholder={t('text_humanizer.coach_entry_placeholder', {
              defaultValue: "Rewrite it the way you'd actually say it…",
            })}
            rows={2}
            className="resize-y text-sm"
            data-testid={`coach-entry-${sentence.index}`}
            aria-invalid={value.trim() !== '' && stillFlagged ? true : undefined}
          />
          {/* Live coaching under the field: what's LEFT to fix, or an all-clear. aria-live so screen
              readers hear the fingerprint clear as the writer types. */}
          <p
            className={cn(
              'text-xs',
              cleared ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground',
            )}
            aria-live="polite"
            data-testid={`coach-live-${sentence.index}`}
          >
            {value.trim() === ''
              ? t('text_humanizer.coach_todo_hint', {
                  defaultValue: 'Add a real detail or your own opinion. Use "I/we". Keep it a little rough.',
                })
              : cleared
                ? t('text_humanizer.coach_row_cleared_hint', {
                    defaultValue: 'Nice — no AI tells left in this one.',
                  })
                : t('text_humanizer.coach_row_remaining_hint', {
                    defaultValue: 'Still reads a little machine-like: {reasons}.',
                    reasons: liveReasons
                      .map((r) =>
                        t(`text_humanizer.coach_reason_${r.kind}`, {
                          defaultValue: REASON_DEFAULTS[r.kind],
                        }),
                      )
                      .join('; '),
                  })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

interface CleanRowProps {
  sentence: CoachSentence;
}

function CleanRow({ sentence }: CleanRowProps) {
  return (
    <div className="flex items-start gap-2 px-1 py-1.5 text-sm text-muted-foreground">
      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-500" aria-hidden="true" />
      <span>{sentence.text}</span>
    </div>
  );
}

/** Assemble the user's version: their rewrite where present, else the original sentence. */
function assemble(sentences: CoachSentence[], rewrites: Map<number, string>): string {
  return sentences
    .map((s) => {
      const edited = rewrites.get(s.index)?.trim();
      return edited && edited !== '' ? edited : s.text;
    })
    .join(' ');
}

// --- The body: progress + sentence rows + assembled "Your version" ---

interface CoachBodyProps {
  sentences: CoachSentence[];
  flagged: CoachSentence[];
  rewrites: Map<number, string>;
  rewrittenCount: number;
  onRewrite: (index: number, value: string) => void;
}

function CoachBody({ sentences, flagged, rewrites, rewrittenCount, onRewrite }: CoachBodyProps) {
  const { t } = useTranslation('tools');
  const [copied, setCopied] = useState(false);

  const pct = flagged.length === 0 ? 100 : Math.round((rewrittenCount / flagged.length) * 100);
  const finished = useMemo(() => assemble(sentences, rewrites), [sentences, rewrites]);

  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(finished);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success(t('text_humanizer.coach_copied', { defaultValue: "Copied — that's your text now." }));
    } catch {
      // clipboard unavailable; silent fail
    }
  }, [finished, t]);

  return (
    <div className="flex flex-col gap-5">
      {/* PROGRESS — count first (work done), never a big percentage that reads as a detector score. */}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          {t('text_humanizer.coach_progress', {
            done: rewrittenCount,
            total: flagged.length,
            defaultValue: '{done} of {total} AI-fingerprint sentences rewritten',
          })}
        </span>
        <Progress value={pct} className="h-1" />
      </div>

      <p className="text-xs text-muted-foreground">
        {t('text_humanizer.coach_guidance', {
          defaultValue:
            'Rewrite each highlighted sentence in your own words — add a real detail or your opinion, use "I/we", and keep it a little rough. Don\'t polish it perfectly. The tell disappears as you make it yours.',
        })}
      </p>

      {/* Sentence-by-sentence: flagged rows get a rewrite field; clean rows show a subtle check. */}
      <div className="flex flex-col gap-3">
        {sentences.map((s) =>
          s.flagged ? (
            <FlaggedRow key={s.index} sentence={s} value={rewrites.get(s.index) ?? ''} onChange={onRewrite} />
          ) : (
            <CleanRow key={s.index} sentence={s} />
          ),
        )}
      </div>

      {/* ASSEMBLE & COPY — the user's stitched version, live. */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle className="text-sm">
            {t('text_humanizer.coach_output_title', { defaultValue: 'Your version' })}
          </CardTitle>
          <Button variant="outline" size="sm" onClick={onCopy} className="gap-1.5" data-testid="coach-copy">
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            {copied
              ? t('text_humanizer.coach_copy_done', { defaultValue: 'Copied' })
              : t('text_humanizer.coach_copy', { defaultValue: 'Copy' })}
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <p className="whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-sm leading-relaxed">
            {finished}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('text_humanizer.coach_output_note', {
              defaultValue:
                'Paste this into your detector to confirm — text you wrote yourself reads human. Untouched sentences keep your original wording.',
            })}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Public component
// ---------------------------------------------------------------------------

export interface CoachInlineProps {
  /** The text to analyze. Internal rewrite state resets whenever this changes. */
  text: string;
  /** When true, wrap the surface in a "Make it yours — {n} AI tells left" Collapsible (used under the
   *  algorithm output). Default false = always-visible (the standalone Coach tab). */
  collapsible?: boolean;
}

export function CoachInline({ text, collapsible = false }: CoachInlineProps) {
  const { t } = useTranslation('tools');
  const sentences = useMemo(() => analyzeText(text), [text]);
  const [rewrites, setRewrites] = useState<Map<number, string>>(new Map());
  const [open, setOpen] = useState(false);

  // New text (a fresh humanize run, or a newly analyzed draft) → drop prior rewrites.
  useEffect(() => {
    setRewrites(new Map());
  }, [text]);

  const onRewrite = useCallback((index: number, value: string) => {
    setRewrites((prev) => new Map(prev).set(index, value));
  }, []);

  const flagged = useMemo(() => sentences.filter((s) => s.flagged), [sentences]);
  const rewrittenCount = useMemo(
    () =>
      flagged.filter((s) => {
        const entry = rewrites.get(s.index)?.trim();
        return entry !== undefined && entry !== '' && detectReasons(entry).length === 0;
      }).length,
    [flagged, rewrites],
  );
  const remaining = flagged.length - rewrittenCount;

  // --- Collapsible variant (under the algorithm output) ---
  if (collapsible) {
    // Nothing flagged in the humanized text — a quiet, honest note, no accordion to open.
    if (flagged.length === 0) {
      return (
        <p className="text-xs text-muted-foreground" data-testid="coach-inline-none">
          {t('text_humanizer.coach_inline_none', {
            defaultValue: 'No common AI tells left in the humanized text.',
          })}
        </p>
      );
    }
    return (
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-between gap-2 sm:w-auto"
            data-testid="coach-inline-toggle"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {remaining > 0
                ? t('text_humanizer.coach_inline_header', {
                    count: remaining,
                    defaultValue: 'Make it yours — {count} AI tells left',
                  })
                : t('text_humanizer.coach_inline_header_clear', {
                    defaultValue: 'Make it yours — all tells cleared',
                  })}
            </span>
            <ChevronDown className={cn('h-4 w-4 transition-transform', open ? 'rotate-180' : '')} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-4">
          <p className="mb-4 text-xs text-muted-foreground">
            {t('text_humanizer.coach_inline_intro', {
              defaultValue:
                'The algorithm cleaned up the draft, but a few sentences still read machine-like. Rewrite them in your own words to make the text genuinely yours — this is the only thing a detector reads as human.',
            })}
          </p>
          <CoachBody
            sentences={sentences}
            flagged={flagged}
            rewrites={rewrites}
            rewrittenCount={rewrittenCount}
            onRewrite={onRewrite}
          />
        </CollapsibleContent>
      </Collapsible>
    );
  }

  // --- Standalone variant (the Coach page mode) ---
  if (flagged.length === 0) {
    return (
      <Card className="border-l-4 border-l-emerald-500" data-testid="coach-inline-none">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">
            {t('text_humanizer.coach_none_title', { defaultValue: 'No AI tells found' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {t('text_humanizer.coach_none_body', {
              defaultValue:
                'Nothing in this draft trips the common AI fingerprints. Reads like a person wrote it.',
            })}
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <CoachBody
      sentences={sentences}
      flagged={flagged}
      rewrites={rewrites}
      rewrittenCount={rewrittenCount}
      onRewrite={onRewrite}
    />
  );
}
