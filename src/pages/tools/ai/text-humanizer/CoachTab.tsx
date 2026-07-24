// CoachTab — the "Find the AI tells" page mode. CLIENT-SIDE and deterministic: no backend, no LLM, no
// cost. It detects the AI fingerprint in each sentence (coach-detect.ts) and guides the USER to rewrite
// those spots in their own words, re-checking each rewrite live as they type.
//
// WHY THIS EXISTS (settled 2026-07-16 by controlled experiment, same finding that shaped
// GuidedRewritePanel): no automated rewrite flips a real detector on faithful English prose. Text a
// person genuinely rewrites IS human text — it reads human because it is. This mode makes that step
// fast: the detector finds the spots, the human does the writing.
//
// HONESTY CONTRACT: never a predicted detector score, never "bypass" or "undetectable" framing. Every
// signal here describes AI *tells* the writer can choose to fix — it is a writing coach, not a cloak.
//
// Sibling to GuidedRewriteTab: that one calls the backend (dormant until GUIDED_REWRITE_ENABLED). This
// one runs entirely in the browser, so it always works — a fully offline path with the same honesty.

import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check, Fingerprint, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
        cleared
          ? 'border-l-emerald-500'
          : 'border-l-amber-400 dark:border-l-amber-500',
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

interface AnalysisViewProps {
  sentences: CoachSentence[];
  rewrites: Map<number, string>;
  onRewrite: (index: number, value: string) => void;
  onReset: () => void;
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

function AnalysisView({ sentences, rewrites, onRewrite, onReset }: AnalysisViewProps) {
  const { t } = useTranslation('tools');
  const [copied, setCopied] = useState(false);

  const flagged = useMemo(() => sentences.filter((s) => s.flagged), [sentences]);
  // A flagged sentence counts as "rewritten" once the user's version trips no fingerprints.
  const rewrittenCount = useMemo(
    () =>
      flagged.filter((s) => {
        const entry = rewrites.get(s.index)?.trim();
        return entry !== undefined && entry !== '' && detectReasons(entry).length === 0;
      }).length,
    [flagged, rewrites],
  );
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

  if (flagged.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <Card className="border-l-4 border-l-emerald-500">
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
        <Button variant="ghost" size="sm" className="self-start" onClick={onReset} data-testid="coach-reset">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('text_humanizer.coach_restart', { defaultValue: 'Analyze a new draft' })}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* PROGRESS — count first (work done), never a big percentage that reads as a detector score. */}
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-sm font-medium">
            {t('text_humanizer.coach_progress', {
              done: rewrittenCount,
              total: flagged.length,
              defaultValue: '{done} of {total} AI-fingerprint sentences rewritten',
            })}
          </span>
          <Button variant="ghost" size="sm" onClick={onReset} data-testid="coach-reset">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t('text_humanizer.coach_restart', { defaultValue: 'Analyze a new draft' })}
          </Button>
        </div>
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
            <FlaggedRow
              key={s.index}
              sentence={s}
              value={rewrites.get(s.index) ?? ''}
              onChange={onRewrite}
            />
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

export function CoachTab() {
  const { t } = useTranslation('tools');
  const [draft, setDraft] = useState('');
  /** Frozen at analyze time — editing the input afterwards must not re-shuffle the highlighted rows. */
  const [analysis, setAnalysis] = useState<CoachSentence[] | null>(null);
  const [rewrites, setRewrites] = useState<Map<number, string>>(new Map());

  const onAnalyze = useCallback(() => {
    setAnalysis(analyzeText(draft));
    setRewrites(new Map());
  }, [draft]);

  const onRewrite = useCallback((index: number, value: string) => {
    setRewrites((prev) => {
      const next = new Map(prev);
      next.set(index, value);
      return next;
    });
  }, []);

  const onReset = useCallback(() => {
    setAnalysis(null);
    setRewrites(new Map());
  }, []);

  const canAnalyze = draft.trim().length > 0;

  if (analysis !== null) {
    return (
      <AnalysisView
        sentences={analysis}
        rewrites={rewrites}
        onRewrite={onRewrite}
        onReset={onReset}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="coach-draft">
          {t('text_humanizer.coach_input_label', { defaultValue: 'Paste your AI draft' })}
        </Label>
        <Textarea
          id="coach-draft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('text_humanizer.coach_input_placeholder', {
            defaultValue: 'Paste the text you want to make your own…',
          })}
          rows={10}
          data-testid="coach-input"
        />
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.coach_input_help', {
            defaultValue:
              'Runs entirely in your browser — nothing is uploaded. We mark the sentences that carry an AI fingerprint and tell you why, so you can rewrite them in your own voice.',
          })}
        </p>
      </div>

      <Button onClick={onAnalyze} disabled={!canAnalyze} className="self-start" data-testid="coach-run">
        <Fingerprint className="h-4 w-4" aria-hidden="true" />
        {t('text_humanizer.coach_analyze', { defaultValue: 'Find the AI tells' })}
      </Button>
    </div>
  );
}
