// AnchorEditTab — the "Write like me" page mode: paste the content + a sample of your OWN writing,
// and the engine rewrites the content to read in your voice (a minimal edit of genuine human text).
//
// Self-contained so TextHumanizerPage does not grow another workflow. Owns its own state; the
// one-click and Guided Rewrite paths are untouched beside it.
//
// Refusal-FIRST by design: refuseIfMajorityAI rejects a seed that itself scores machine-written (the
// common case — a student pastes AI text as their "sample"). The onboarding and refusal states are the
// product here, not the happy path. No detector number is ever shown (server drops it before us).
//
// Dormant-safe: the backend 501s until ANCHOR_ENABLED=1, surfaced as AnchorUnavailableError → an
// explanatory notice rather than an error.

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Wand2, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { HUMANIZER_MIN_WORDS, wordCount } from '@/lib/schemas/humanizer';
import { fetchAnchor, AnchorUnavailableError, type AnchorResult } from '@/lib/runners/anchor-runner';
import { moderationMessage } from '@/lib/runners/moderation';

/** A seed only needs a few genuine sentences — much shorter than the content being rewritten. */
const SEED_MIN_WORDS = 15;

export function AnchorEditTab() {
  const { t } = useTranslation('tools');
  const [source, setSource] = useState('');
  const [anchor, setAnchor] = useState('');
  const [result, setResult] = useState<AnchorResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sourceShort = wordCount(source) < HUMANIZER_MIN_WORDS;
  const seedShort = wordCount(anchor) < SEED_MIN_WORDS;
  const tooShort = sourceShort || seedShort;

  const onRun = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(null);
    setResult(null);
    try {
      const res = await fetchAnchor(source, anchor);
      setResult(res);
    } catch (e) {
      const mod = moderationMessage(e, t);
      if (mod) setError(mod);
      else if (e instanceof AnchorUnavailableError) setUnavailable(e.message);
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [source, anchor]);

  const onCopy = useCallback(() => {
    if (!result?.output) return;
    void navigator.clipboard.writeText(result.output);
    toast.success(t('text_humanizer.anchor_copied', { defaultValue: "Copied — that's your text now." }));
  }, [result, t]);

  if (unavailable) {
    return (
      <Alert>
        <AlertDescription className="text-sm">
          {t('text_humanizer.anchor_unavailable', {
            defaultValue: 'Anchor edit is not enabled on this deployment yet.',
          })}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {t('text_humanizer.anchor_intro', {
          defaultValue:
            'Paste the text you want to rewrite, plus a few sentences you actually wrote. We fold the facts of the first into the voice of the second — so the result reads like you, not a machine.',
        })}
      </p>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="anchor-source">
          {t('text_humanizer.anchor_source_label', { defaultValue: 'The text to rewrite' })}
        </Label>
        <Textarea
          id="anchor-source"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          placeholder={t('text_humanizer.anchor_source_placeholder', {
            defaultValue: 'Paste the content whose facts and meaning you want to keep…',
          })}
          rows={7}
          data-testid="hm-anchor-source"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="anchor-seed">
          {t('text_humanizer.anchor_seed_label', { defaultValue: 'A sample of your own writing' })}
        </Label>
        <Textarea
          id="anchor-seed"
          value={anchor}
          onChange={(e) => setAnchor(e.target.value)}
          placeholder={t('text_humanizer.anchor_seed_placeholder', {
            defaultValue: 'Paste a few sentences you actually wrote — an old essay, an email, a journal entry…',
          })}
          rows={5}
          data-testid="hm-anchor-seed"
        />
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.anchor_seed_help', {
            defaultValue:
              'This is the voice we match. It must be genuinely yours — a machine-written sample gets refused, because it cannot anchor your voice.',
          })}
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="text-xs">
            {t('text_humanizer.anchor_error', { defaultValue: 'Could not rewrite that. Please try again.' })}
          </AlertDescription>
        </Alert>
      ) : null}

      <Button onClick={onRun} disabled={loading || tooShort} className="self-start" data-testid="hm-anchor-run">
        {loading ? <Loader2 className="animate-spin" /> : <Wand2 />}
        {t('text_humanizer.anchor_run', { defaultValue: 'Rewrite in my voice' })}
      </Button>

      {tooShort && (source.trim() !== '' || anchor.trim() !== '') ? (
        <p className="text-xs text-muted-foreground">
          {t('text_humanizer.anchor_too_short', {
            count: SEED_MIN_WORDS,
            defaultValue: 'Add a bit more text — at least a few sentences in each box.',
          })}
        </p>
      ) : null}

      {/* REFUSAL — the seed itself read as machine-written. Neutral copy, no score; keep the inputs so
          the writer can swap the seed and retry. This is the product, not an error. */}
      {result && !result.accepted ? (
        <Alert data-testid="hm-anchor-refused">
          <AlertDescription className="text-sm">
            {t('text_humanizer.anchor_refused', {
              defaultValue:
                "This sample reads as machine-written, so it can't anchor your voice. Paste a few sentences you wrote yourself.",
            })}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* SUCCESS */}
      {result && result.accepted ? (
        <div className="flex flex-col gap-2" data-testid="hm-anchor-success">
          <div className="whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-sm" data-testid="hm-anchor-output">
            {result.output}
          </div>
          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={onCopy} data-testid="hm-anchor-copy">
              <Copy className="h-3.5 w-3.5" />
              {t('text_humanizer.anchor_copy', { defaultValue: 'Copy' })}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t('text_humanizer.anchor_success_note', {
                defaultValue:
                  "This is your writing's phrasing carrying the source's facts — check it still says what you mean.",
              })}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
