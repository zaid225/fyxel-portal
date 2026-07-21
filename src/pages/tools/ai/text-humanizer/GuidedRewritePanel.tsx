// GuidedRewritePanel — the honest path to text that is genuinely the student's own.
//
// WHY THIS EXISTS (settled 2026-07-16 by controlled experiment): no automated rewrite flips real
// GPTZero on faithful English prose. We ran lynote's exact back-translation chain on NiuTrans's own
// LMT-60-4B at full fidelity → 100% AI. The control was decisive: the LOSSY run (the chain had
// silently deleted a sentence) scored 44% "human"; restoring the content returned it to 100%. The
// score tracked DELETED CONTENT, not humanization.
//
// GPTZero's own FAQ names the only real exception: it is "not trained to identify AI-generated text
// after it has been heavily modified after generation". Text a student genuinely rewrites IS human
// text — it passes because there is nothing to detect, permanently, through every retrain. This
// panel makes that step take ninety seconds instead of an hour.
//
// PRODUCT INVARIANT: never show a number a student will trust that a real scan will contradict.
// There is no predicted detector score here and there must never be one. Competitors print a
// hardcoded "99% Human" beside a padlocked GPTZero badge they never call; our users are students,
// and a wrong number costs them a misconduct hearing, not a refund.

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Check, ArrowRight, Copy, Download } from 'lucide-react';
import { toast } from 'sonner';

import { useDebounce } from '@/hooks/useDebounce';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { downloadBlob } from '@/lib/tools/export-text';
import { cn } from '@/lib/utils';
import {
  checkGuideEdit,
  humanZone,
  ownWordsPct,
  scoreSentence,
  type GuideResult,
  type GuidedSpan,
} from '@/lib/runners/guide-runner';
import { HumanZoneIndicator } from './HumanZoneIndicator';

interface GuidedRewritePanelProps {
  /** The draft that was analyzed. Span offsets index into THIS string. */
  draft: string;
  guide: GuideResult;
  /** Called with the assembled text once the student has rewritten something. */
  onTextChange?: (text: string) => void;
}

/** Rebuild the full draft with the student's accepted rewrites substituted in, by offset. */
function assemble(draft: string, spans: GuidedSpan[], accepted: Map<number, string>): string {
  let out = '';
  let cursor = 0;
  for (const s of spans) {
    const replacement = accepted.get(s.index);
    if (replacement === undefined) continue;
    out += draft.slice(cursor, s.start) + replacement;
    cursor = s.end;
  }
  return out + draft.slice(cursor);
}

export function GuidedRewritePanel({ draft, guide, onTextChange }: GuidedRewritePanelProps) {
  const { t } = useTranslation('tools');
  const [accepted, setAccepted] = useState<Map<number, string>>(new Map());
  const [activeIndex, setActiveIndex] = useState<number | null>(
    guide.spans.find((s) => s.flagged)?.index ?? null,
  );
  const [entry, setEntry] = useState('');
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [softNote, setSoftNote] = useState<string | null>(null);
  // Phase 2 — LIVE Surprise for the student's in-progress rewrite. null until they type; once set, the
  // Surprise meter reflects THEIR text so the bar climbs as they make the sentence less predictable.
  const [liveSurprise, setLiveSurprise] = useState<number | null>(null);
  const debouncedEntry = useDebounce(entry, 500);
  // Phase 3 — re-scored surprise of each ACCEPTED rewrite, keyed by span index. Feeds the 2D human-zone
  // dot so it climbs as sentences become the student's own (the original spans start AI-flat).
  const [acceptedSurprise, setAcceptedSurprise] = useState<Map<number, number>>(new Map());

  const flagged = useMemo(() => guide.spans.filter((s) => s.flagged), [guide.spans]);
  const pct = useMemo(() => ownWordsPct(guide.spans, accepted), [guide.spans, accepted]);
  const active = useMemo(
    () => guide.spans.find((s) => s.index === activeIndex) ?? null,
    [guide.spans, activeIndex],
  );
  // The Surprise meter shows the LIVE reading of the student's rewrite once they start typing, and the
  // flagged sentence's analysis-time Surprise before that — so the bar visibly climbs as they work.
  const shownSurprise = liveSurprise ?? active?.surprise ?? null;
  // Doc-level position for the 2D human-zone dot, updated as accepted rewrites are re-scored in.
  const zone = useMemo(() => humanZone(guide.spans, acceptedSurprise), [guide.spans, acceptedSurprise]);

  const selectSpan = useCallback(
    (span: GuidedSpan) => {
      setActiveIndex(span.index);
      setEntry(accepted.get(span.index) ?? '');
      setFailure(null);
      setSoftNote(null);
      setLiveSurprise(null); // drop the previous sentence's live reading immediately
    },
    [accepted],
  );

  // Re-score the in-progress rewrite as the student types (debounced). Empty entry → clear the live
  // reading so the meter falls back to the flagged sentence's analysis-time Surprise. A stale-guard
  // ignores a slow response that resolves after the input moved on. Silent-degrade: scoreSentence
  // never throws, so a dormant/unavailable scorer just leaves the static meter in place.
  useEffect(() => {
    if (debouncedEntry.trim() === '') {
      setLiveSurprise(null);
      return;
    }
    let cancelled = false;
    void scoreSentence(debouncedEntry).then((s) => {
      if (!cancelled) setLiveSurprise(s);
    });
    return () => {
      cancelled = true;
    };
  }, [debouncedEntry]);

  const onCheck = useCallback(async () => {
    if (!active || entry.trim() === '') return;
    setChecking(true);
    setFailure(null);
    setSoftNote(null);
    try {
      const verdict = await checkGuideEdit(active.text, entry);
      if (!verdict.ok) {
        // Always say WHAT broke. A bare rejection teaches a student nothing.
        // The server's message is already plain-language and specific ("drops the number 24.3").
        // It is generated per-edit from the student's own text, so it cannot be a static i18n key;
        // the fallback is translated. Localizing the dynamic text is tracked for the backend.
        setFailure(
          verdict.message ??
            t('text_humanizer.guided_gate_generic', {
              defaultValue: 'That version did not keep the original meaning.',
            }),
        );
        return;
      }
      const acceptedText = entry.trim();
      const next = new Map(accepted).set(active.index, acceptedText);
      setAccepted(next);
      onTextChange?.(assemble(draft, guide.spans, next));

      // Re-score the accepted rewrite so the 2D human-zone dot reflects THIS sentence's new texture,
      // not its AI-flat original. Fire-and-forget + silent-degrade: the dot is motivation, never a
      // gate, so a scorer hiccup must not block the accept flow. Prefer the live reading if it already
      // matches what we're committing (saves a call), else re-score.
      const captured =
        liveSurprise !== null && debouncedEntry.trim() === acceptedText
          ? Promise.resolve(liveSurprise)
          : scoreSentence(acceptedText);
      const acceptedIndex = active.index;
      void captured.then((s) => {
        if (typeof s === 'number') {
          setAcceptedSurprise((prev) => new Map(prev).set(acceptedIndex, s));
        }
      });

      if (verdict.remainingTells.length > 0) {
        // Soft note, never a block — their sentence, their call.
        setSoftNote(
          t(
            verdict.remainingTells.length > 1
              ? 'text_humanizer.guided_soft_tell_other'
              : 'text_humanizer.guided_soft_tell_one',
            {
              tells: verdict.remainingTells.join('", "'),
              defaultValue:
                "Accepted. Heads up: \"{tells}\" is a phrase AI leans on — worth a second look, but it's your call.",
            },
          ),
        );
      }
      toast.success(
        t('text_humanizer.guided_saved', { defaultValue: 'Saved — that sentence is yours now.' }),
      );

      const nextSpan = flagged.find((s) => !next.has(s.index));
      if (nextSpan) selectSpan(nextSpan);
      else setActiveIndex(null);
    } catch (e) {
      toast.error(
        e instanceof Error
          ? e.message
          : t('text_humanizer.guided_check_failed', { defaultValue: 'Could not check that edit.' }),
      );
    } finally {
      setChecking(false);
    }
  }, [active, entry, accepted, draft, guide.spans, flagged, onTextChange, selectSpan, liveSurprise, debouncedEntry]);

  // Render the draft from OFFSETS, never by string-matching — a repeated sentence would
  // otherwise highlight the wrong one.
  const rendered = useMemo(() => {
    const out: React.ReactNode[] = [];
    let cursor = 0;
    guide.spans.forEach((s) => {
      // Multi-line deliberately: the single-line form trips lint-i18n's parser, which reads the
      // `) out.push(` fragment as a JSX text literal. There is no display string here — the child
      // is an expression — but the rule is worth keeping loud, so give it something it can parse.
      if (s.start > cursor) {
        out.push(<span key={`gap-${s.index}`}>{draft.slice(cursor, s.start)}</span>);
      }
      const done = accepted.has(s.index);
      out.push(
        s.flagged ? (
          <button
            key={s.index}
            type="button"
            onClick={() => selectSpan(s)}
            className={cn(
              'rounded-sm text-left underline decoration-2 underline-offset-4 transition-colors',
              done
                ? 'text-muted-foreground decoration-muted-foreground/40'
                : 'decoration-primary/60 hover:bg-primary/10',
              activeIndex === s.index ? 'bg-primary/10 decoration-primary' : '',
            )}
          >
            {done ? accepted.get(s.index) : s.text}
          </button>
        ) : (
          <span key={s.index}>{s.text}</span>
        ),
      );
      cursor = s.end;
    });
    if (cursor < draft.length) out.push(<span key="tail">{draft.slice(cursor)}</span>);
    return out;
  }, [draft, guide.spans, accepted, activeIndex, selectSpan]);

  const allDone = flagged.length > 0 && flagged.every((s) => accepted.has(s.index));

  // THE POINT OF THE WHOLE SCREEN. assemble() already existed, but its output went to an optional
  // onTextChange that nobody passed — so a student could rewrite every sentence, be told "all done",
  // and have no way to get their text out except retyping it from the marked-up draft. The work
  // happened and they got nothing: the same failure as the PDF panel discarding its extracted text.
  const finished = useMemo(() => assemble(draft, guide.spans, accepted), [draft, guide.spans, accepted]);
  const copyFinished = useCallback(() => {
    void navigator.clipboard.writeText(finished);
    toast.success(t('text_humanizer.guided_copied', { defaultValue: "Copied — that's your text now." }));
  }, [finished, t]);

  return (
    <div className="flex flex-col gap-5">
      {/* PROGRESS — deliberately NOT a big percentage.
          A large "71%" at the top of an AI humanizer reads as a detector score, which is exactly the
          confusion this product refuses to create. Lead with the COUNT (work done); let the bar carry
          the word-weighted share. Every number a student sees here describes their own effort, never
          a prediction about anyone's classifier. The 2D texture map sits alongside as motivation. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex flex-1 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-sm font-medium">
            {t('text_humanizer.guided_progress', {
              done: accepted.size,
              total: flagged.length,
              defaultValue: '{done}/{total} sentences rewritten',
            })}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('text_humanizer.guided_meter_label', {
              pct,
              defaultValue: '{pct}% in your own words',
            })}
          </span>
        </div>
        <Progress value={pct} className="h-1" />
        {/* RHYTHM (burstiness) — how much your sentence lengths/surprise vary. Craft signal, not a
            score. Low = flat/uniform → coach the student to break the rhythm (Step B). */}
        {typeof guide.rhythm === 'number' ? (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground" data-testid="hm-guide-rhythm">
            <span className="font-medium uppercase tracking-wide">
              {t('text_humanizer.rhythm_label', { defaultValue: 'Rhythm' })}
            </span>
            <div className="h-1 w-16 overflow-hidden rounded bg-muted">
              <div
                className="h-full rounded bg-primary"
                style={{ width: `${Math.round(Math.max(0, Math.min(1, guide.rhythm)) * 100)}%` }}
              />
            </div>
            <span>
              {guide.rhythm < 0.4
                ? t('text_humanizer.rhythm_low', {
                    defaultValue: 'Flat — break it up: put a short sentence next to a long one.',
                  })
                : t('text_humanizer.rhythm_high', { defaultValue: 'Good variation.' })}
            </span>
          </div>
        ) : null}
        {accepted.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button size="sm" variant="outline" onClick={copyFinished} data-testid="hm-guide-copy">
              <Copy className="h-4 w-4" aria-hidden="true" />
              {t('text_humanizer.guided_copy', { defaultValue: 'Copy your version' })}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => downloadBlob('my-rewrite.txt', finished, 'text/plain;charset=utf-8')}
              data-testid="hm-guide-download"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('text_humanizer.guided_download', { defaultValue: 'Download .txt' })}
            </Button>
          </div>
        ) : null}
      </div>

        {/* 2D TEXTURE MAP — Surprise × Rhythm. Needs both axes (≥2 scored sentences), so it hides on a
            single-sentence draft or when the scorer is off. A craft signal, never a detector score. */}
        {typeof zone.surprise === 'number' && typeof zone.rhythm === 'number' ? (
          <HumanZoneIndicator surprise={zone.surprise} rhythm={zone.rhythm} />
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* THE HERO — their draft, marked in place. Their work is the subject of this screen, so it
            gets the space and the reading typography; everything else is apparatus around it. */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('text_humanizer.guided_draft_title', { defaultValue: 'Your draft' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-[15px] leading-8">{rendered}</p>
          </CardContent>
        </Card>

        {/* THE MARGIN NOTE — tethered to the active mark by the shared primary accent, so the question
            reads as attached to that sentence rather than as a separate widget in a grid. */}
        <div className="lg:sticky lg:top-6 lg:self-start">
          {active ? (
            <div className="flex flex-col gap-4 border-l-2 border-primary pl-4">
              <div className="flex flex-wrap gap-1.5">
                {active.reasons.map((r, i) => (
                  <Badge key={`${r.kind}-${i}`} variant="secondary" className="font-normal">
                    {r.explain}
                  </Badge>
                ))}
              </div>

              {/* SURPRISE meter — a writing-craft signal (how unpredictable this sentence reads under a
                  language model), NEVER a detector probability. Low surprise = predictable = coach the
                  student to inject their own unexpected words (Step A). Live: reflects the student's
                  in-progress rewrite (debounced) so the bar climbs as they write. */}
              {typeof shownSurprise === 'number' ? (
                <div className="flex flex-col gap-1" data-testid="hm-guide-surprise">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium uppercase tracking-wide text-muted-foreground">
                      {t('text_humanizer.surprise_label', { defaultValue: 'Surprise' })}
                    </span>
                    <span className="text-muted-foreground" aria-live="polite">
                      {shownSurprise < 0.35
                        ? t('text_humanizer.surprise_low', {
                            defaultValue: 'Predictable — swap in a word the machine would not expect.',
                          })
                        : shownSurprise < 0.6
                          ? t('text_humanizer.surprise_mid', {
                              defaultValue: 'Getting there — one or two sharper, more personal words.',
                            })
                          : t('text_humanizer.surprise_high', { defaultValue: 'Reads like you.' })}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded bg-muted">
                    <div
                      className="h-full rounded bg-primary transition-all"
                      style={{ width: `${Math.round(Math.max(0, Math.min(1, shownSurprise)) * 100)}%` }}
                    />
                  </div>
                </div>
              ) : null}

              <p className="text-sm font-medium leading-6">{active.question}</p>

              <Textarea
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                placeholder={t('text_humanizer.guided_placeholder', {
                  defaultValue: "Write it the way you'd actually say it…",
                })}
                rows={6}
                data-testid="hm-guide-entry"
              />

              {failure ? (
                <Alert variant="destructive">
                  <AlertDescription className="text-xs">{failure}</AlertDescription>
                </Alert>
              ) : null}
              {softNote ? (
                <Alert>
                  <AlertDescription className="text-xs">{softNote}</AlertDescription>
                </Alert>
              ) : null}

              <div className="flex items-center gap-1">
                <Button
                  onClick={onCheck}
                  disabled={checking || entry.trim() === ''}
                  data-testid="hm-guide-check"
                >
                  {checking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {t('text_humanizer.guided_check', { defaultValue: 'Check my version' })}
                </Button>
                {flagged.length > 1 ? (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const rest = flagged.filter(
                        (s) => s.index !== active.index && !accepted.has(s.index),
                      );
                      if (rest[0]) selectSpan(rest[0]);
                    }}
                  >
                    {t('text_humanizer.guided_skip', { defaultValue: 'Skip' })}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 border-l-2 border-border pl-4">
              <p className="text-sm font-medium">
                {allDone
                  ? t('text_humanizer.guided_done_title', { defaultValue: 'All done' })
                  : t('text_humanizer.guided_none_title', { defaultValue: 'Nothing to rewrite' })}
              </p>
              <p className="text-sm text-muted-foreground">
                {allDone
                  ? t('text_humanizer.guided_all_done_body', {
                      defaultValue:
                        'Every flagged sentence is now in your own words. That is what makes it genuinely yours — and it is the one thing no rewriting tool can do for you.',
                    })
                  : t('text_humanizer.guided_none_body', {
                      defaultValue: 'Nothing in this draft reads as machine-written. Nice.',
                    })}
              </p>
              {allDone ? (
                <Button className="mt-2 self-start" onClick={copyFinished} data-testid="hm-guide-copy-done">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('text_humanizer.guided_copy', { defaultValue: 'Copy your version' })}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Document-level observations + the honesty contract. Last, quiet, always present: it is what
          separates this from a padlocked "99% Human" badge, but it is apparatus, not the subject. */}
      <div className="flex flex-col gap-2 border-t pt-4">
        {guide.docNotes.map((n) => (
          <p key={n.kind} className="text-xs text-muted-foreground">
            {n.explain}
          </p>
        ))}
        <p className="text-xs text-muted-foreground">{guide.caveat}</p>
      </div>
    </div>
  );
}
