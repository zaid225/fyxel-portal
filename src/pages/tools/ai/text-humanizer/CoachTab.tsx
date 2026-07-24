// CoachTab — the standalone "Find the AI tells" page mode. CLIENT-SIDE and deterministic: no backend,
// no LLM, no cost. Paste a draft → analyze → the shared CoachInline surface lists the AI-fingerprint
// sentences with inline rewrite fields that re-check live.
//
// The analysis surface itself lives in CoachInline (shared with the algorithm output's "Make it yours"
// section), so this tab is just the input + the frozen-at-analyze-time text handed to CoachInline.
//
// HONESTY CONTRACT: never a predicted detector score, never "bypass"/"undetectable". The detector finds
// the spots; the human does the writing — the only thing that reads as genuinely human.

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Fingerprint, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CoachInline } from './CoachInline';

export function CoachTab() {
  const { t } = useTranslation('tools');
  const [draft, setDraft] = useState('');
  /** Frozen at analyze time so editing the input afterwards does not re-shuffle the highlighted rows. */
  const [analyzedText, setAnalyzedText] = useState<string | null>(null);

  const onAnalyze = useCallback(() => setAnalyzedText(draft), [draft]);
  const onReset = useCallback(() => setAnalyzedText(null), []);
  const canAnalyze = draft.trim().length > 0;

  if (analyzedText !== null) {
    return (
      <div className="flex flex-col gap-4">
        <Button variant="ghost" size="sm" className="self-start" onClick={onReset} data-testid="coach-reset">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('text_humanizer.coach_restart', { defaultValue: 'Analyze a new draft' })}
        </Button>
        <CoachInline text={analyzedText} />
      </div>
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
