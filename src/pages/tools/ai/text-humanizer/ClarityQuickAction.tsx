/**
 * ClarityQuickAction.tsx — a secondary, additive $0 "clean up" action.
 *
 * Runs the deterministic clarity pass (POST /api/ai/clarity): strips stock
 * scaffolds and verbose collocations, keeps every fact, and returns the writer's
 * text (edited or kept). No LLM, no detector score, no bypass claim.
 *
 * Fully self-contained: it reads the current draft and owns its own state, so it
 * never touches the main humanize run flow (StructuredToolShell). Dormant-safe —
 * if the endpoint isn't deployed it hides itself.
 *
 * Portal conventions: shadcn only, every string through t() with an English
 * defaultValue, ternaries not &&-with-number, counts not percentages.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Check, Copy, Loader2, Sparkles } from 'lucide-react';
import { runClarity, ClarityUnavailableError, type ClarityResult } from '@/lib/runners/clarity-runner';
import { moderationMessage } from '@/lib/runners/moderation';

const MIN_WORDS = 30;

interface Props {
  text: string;
}

export function ClarityQuickAction({ text }: Props) {
  const { t } = useTranslation('tools');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ClarityResult | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const canRun = wordCount >= MIN_WORDS && !running;

  // Once we learn the endpoint is dormant, stop offering the action entirely.
  if (unavailable) return null;

  const run = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    setCopied(false);
    try {
      setResult(await runClarity(text));
    } catch (e) {
      const mod = moderationMessage(e, t);
      if (mod) {
        setError(mod);
      } else if (e instanceof ClarityUnavailableError) {
        setUnavailable(true);
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setRunning(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      toast.success(t('text_humanizer.clarity_copied', { defaultValue: 'Copied' }));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — silent */
    }
  };

  return (
    <div className="mt-3 space-y-2 rounded-md border border-dashed p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {t('text_humanizer.clarity_title', { defaultValue: 'Quick clean-up (no AI)' })}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {t('text_humanizer.clarity_help', {
              defaultValue:
                'A free deterministic pass that removes stock filler and keeps every fact. Not a way to pass a detector.',
            })}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={run}
          disabled={!canRun}
          data-testid="hm-clarity-run"
          className="shrink-0"
        >
          {running ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t('text_humanizer.clarity_run', { defaultValue: 'Clean up' })}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {result ? (
        result.status === 'edited' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-muted-foreground">
                {t('text_humanizer.clarity_edited_note', {
                  defaultValue: 'Cleaned {{count}} of {{total}} sentences. Facts unchanged.',
                  count: result.stats?.sentencesEdited ?? 0,
                  total: result.stats?.sentencesTotal ?? 0,
                })}
              </span>
              <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={copy} data-testid="hm-clarity-copy">
                {copied ? (
                  <Check className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                )}
                {t('text_humanizer.clarity_copy', { defaultValue: 'Copy' })}
              </Button>
            </div>
            <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded bg-muted/40 p-2 text-sm">
              {result.text}
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {result.message ??
              t('text_humanizer.clarity_kept', { defaultValue: 'Nothing needed cleaning — your text was kept as-is.' })}
          </p>
        )
      ) : null}
    </div>
  );
}
