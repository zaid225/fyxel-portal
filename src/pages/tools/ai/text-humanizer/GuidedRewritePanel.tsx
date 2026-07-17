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

import { useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Check, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  checkGuideEdit,
  ownWordsPct,
  type GuideResult,
  type GuidedSpan,
} from '@/lib/runners/guide-runner';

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

  const flagged = useMemo(() => guide.spans.filter((s) => s.flagged), [guide.spans]);
  const pct = useMemo(() => ownWordsPct(guide.spans, accepted), [guide.spans, accepted]);
  const active = useMemo(
    () => guide.spans.find((s) => s.index === activeIndex) ?? null,
    [guide.spans, activeIndex],
  );

  const selectSpan = useCallback(
    (span: GuidedSpan) => {
      setActiveIndex(span.index);
      setEntry(accepted.get(span.index) ?? '');
      setFailure(null);
      setSoftNote(null);
    },
    [accepted],
  );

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
      const next = new Map(accepted).set(active.index, entry.trim());
      setAccepted(next);
      onTextChange?.(assemble(draft, guide.spans, next));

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
                "Accepted. Heads up: \"{{tells}}\" is a phrase AI leans on — worth a second look, but it's your call.",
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
  }, [active, entry, accepted, draft, guide.spans, flagged, onTextChange, selectSpan]);

  // Render the draft from OFFSETS, never by string-matching — a repeated sentence would
  // otherwise highlight the wrong one.
  const rendered = useMemo(() => {
    const out: React.ReactNode[] = [];
    let cursor = 0;
    guide.spans.forEach((s) => {
      if (s.start > cursor) out.push(<span key={`gap-${s.index}`}>{draft.slice(cursor, s.start)}</span>);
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
                ? 'decoration-emerald-500/70 text-muted-foreground'
                : 'decoration-amber-500/70 hover:bg-amber-500/10',
              activeIndex === s.index && 'bg-amber-500/15',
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

  return (
    <div className="flex flex-col gap-4">
      {/* The meter. A real number about OUR analysis — not a guess about anyone's detector. */}
      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium">
              {t('text_humanizer.guided_meter', {
                pct,
                defaultValue: '{{pct}}% of the flagged text is now in your own words',
              })}
            </span>
            <span className="text-xs text-muted-foreground">
              {t('text_humanizer.guided_progress', {
                done: accepted.size,
                total: flagged.length,
                defaultValue: '{{done}}/{{total}} sentences rewritten',
              })}
            </span>
          </div>
          <Progress value={pct} />
          <p className="text-xs text-muted-foreground">{guide.caveat}</p>
        </CardContent>
      </Card>

      {guide.docNotes.length > 0 && (
        <Alert>
          <AlertTitle className="text-sm">
            {t('text_humanizer.guided_docnotes_title', { defaultValue: 'About this draft' })}
          </AlertTitle>
          <AlertDescription>
            <ul className="flex flex-col gap-1 text-xs">
              {guide.docNotes.map((n) => (
                <li key={n.kind}>{n.explain}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Left: the draft, marked in place. */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              {t('text_humanizer.guided_draft_title', { defaultValue: 'Your draft' })}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm leading-7">{rendered}</p>
          </CardContent>
        </Card>

        {/* Right: the active sentence — why it is marked, and the question only they can answer. */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              {active
                ? t('text_humanizer.guided_active_title', { defaultValue: 'Make this one yours' })
                : allDone
                  ? t('text_humanizer.guided_done_title', { defaultValue: 'All done' })
                  : t('text_humanizer.guided_none_title', { defaultValue: 'Nothing to rewrite' })}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {active ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {active.reasons.map((r, i) => (
                    <Badge key={`${r.kind}-${i}`} variant="secondary" className="font-normal">
                      {r.explain}
                    </Badge>
                  ))}
                </div>

                <blockquote className="border-l-2 border-amber-500/60 pl-3 text-sm italic text-muted-foreground">
                  {active.text}
                </blockquote>

                <p className="text-sm font-medium">{active.question}</p>

                <Textarea
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                  placeholder={t('text_humanizer.guided_placeholder', {
                    defaultValue: "Write it the way you'd actually say it…",
                  })}
                  rows={5}
                />

                {failure && (
                  <Alert variant="destructive">
                    <AlertDescription className="text-xs">{failure}</AlertDescription>
                  </Alert>
                )}
                {softNote && (
                  <Alert>
                    <AlertDescription className="text-xs">{softNote}</AlertDescription>
                  </Alert>
                )}

                <div className="flex items-center gap-2">
                  <Button onClick={onCheck} disabled={checking || entry.trim() === ''}>
                    {checking ? <Loader2 className="animate-spin" /> : <Check />}
                    {t('text_humanizer.guided_check', { defaultValue: 'Check my version' })}
                  </Button>
                  {flagged.length > 1 && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        const rest = flagged.filter((s) => s.index !== active.index && !accepted.has(s.index));
                        if (rest[0]) selectSpan(rest[0]);
                      }}
                    >
                      {t('text_humanizer.guided_skip', { defaultValue: 'Skip' })} <ArrowRight />
                    </Button>
                  )}
                </div>
              </>
            ) : (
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
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
