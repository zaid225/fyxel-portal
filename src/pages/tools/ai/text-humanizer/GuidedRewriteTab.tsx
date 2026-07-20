// GuidedRewriteTab — the "Guide me" page mode: paste a draft, get it analyzed, rewrite it yourself.
//
// Self-contained so TextHumanizerPage (already 1200+ lines) does not grow another workflow. It owns
// its own draft + analysis state; the one-click humanize path is untouched beside it.
//
// Dormant-safe: the backend 501s until GUIDED_REWRITE_ENABLED=1, which surfaces as
// GuideUnavailableError. We then render an explanatory notice rather than an error — the mode simply
// is not on yet.

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Wand2 } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { HUMANIZER_MIN_WORDS, wordCount } from '@/lib/schemas/humanizer';
import { fetchGuide, GuideUnavailableError, type GuideResult } from '@/lib/runners/guide-runner';
import { moderationMessage } from '@/lib/runners/moderation';
import { normalizeInput } from '@/lib/normalize-input';
import { GuidedRewritePanel } from './GuidedRewritePanel';

export function GuidedRewriteTab() {
  const { t } = useTranslation('tools');
  const [draft, setDraft] = useState('');
  /** The text the analysis was run against. Span offsets index into THIS, so it must be frozen at
   *  analyze time — editing the textarea afterwards must not shift the highlights. */
  const [analyzed, setAnalyzed] = useState<string | null>(null);
  const [guide, setGuide] = useState<GuideResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const words = wordCount(draft);
  const tooShort = words < HUMANIZER_MIN_WORDS;

  const onAnalyze = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(null);
    // Strip invisibles ONCE, here, and use the same normalized string for both the analysis request
    // and the frozen `analyzed` snapshot. The panel slices `analyzed` by the server's [start,end)
    // offsets — computed on exactly this string — so a zero-width space in the paste can no longer
    // shift every underline. (The server also normalizes; matching it here is what keeps them aligned.)
    const normalized = normalizeInput(draft);
    try {
      const result = await fetchGuide(normalized);
      setGuide(result);
      setAnalyzed(normalized);
    } catch (e) {
      const mod = moderationMessage(e, t);
      if (mod) setError(mod);
      else if (e instanceof GuideUnavailableError) setUnavailable(e.message);
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [draft]);

  if (unavailable) {
    return (
      <Alert>
        <AlertDescription className="text-sm">
          {t('text_humanizer.guided_unavailable', {
            defaultValue: 'Guided Rewrite is not enabled on this deployment yet.',
          })}
        </AlertDescription>
      </Alert>
    );
  }

  if (guide && analyzed !== null) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            setGuide(null);
            setAnalyzed(null);
          }}
        >
          {t('text_humanizer.guided_restart', { defaultValue: 'Start over with a new draft' })}
        </Button>
        <GuidedRewritePanel draft={analyzed} guide={guide} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="guide-draft">
          {t('text_humanizer.guided_input_label', { defaultValue: 'Paste your draft' })}
        </Label>
        <Textarea
          id="guide-draft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('text_humanizer.guided_input_placeholder', {
            defaultValue: 'Paste the text you want to make your own…',
          })}
          rows={10}
          data-testid="hm-guide-input"
        />
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.guided_input_help', {
            defaultValue:
              'We mark the sentences that read as machine-written and tell you why. You rewrite them — we check you kept the facts. That is what makes the text genuinely yours.',
          })}
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button onClick={onAnalyze} disabled={loading || tooShort} className="self-start" data-testid="hm-guide-run">
        {loading ? <Loader2 className="animate-spin" /> : <Wand2 />}
        {t('text_humanizer.guided_analyze', { defaultValue: 'Show me what to fix' })}
      </Button>

      {tooShort && draft.trim() !== '' ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.guided_too_short', {
            count: HUMANIZER_MIN_WORDS,
            defaultValue: 'Paste at least {{count}} words.',
          })}
        </p>
      ) : null}
    </div>
  );
}
