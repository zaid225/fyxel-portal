/**
 * HumanizerInputPanel.tsx — The simplified input surface.
 *
 * WHAT CHANGED
 * Register, tone, strength, and dialect are gone from the UI. They are derived
 * from `purpose` server-side (see purpose-resolver.ts) and remain available as
 * API overrides. Every visible dropdown is an implicit promise that tuning it
 * will help; when the result disappoints, that promise quietly blames the
 * writer. Four controls that rarely change the outcome were making that promise
 * four times.
 *
 * Remaining controls: the draft, the purpose, and an optional voice sample.
 *
 * Follows the existing portal conventions: shadcn only, no native dialogs,
 * every string through t() with an English defaultValue fallback, ternaries
 * rather than &&-with-number.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ChevronDown, Loader2 } from 'lucide-react';
import {
  PURPOSE_LABELS, PURPOSE_ORDER, type Purpose,
} from '@/lib/purpose-resolver';

const TEXT_MAX = 20_000;
const VOICE_MAX = 5_000;
const MIN_WORDS = 40;

export interface HumanizerSubmitPayload {
  text: string;
  purpose: Purpose;
  styleSample?: string;
}

interface Props {
  onSubmit: (payload: HumanizerSubmitPayload) => void;
  isRunning: boolean;
}

export function HumanizerInputPanel({ onSubmit, isRunning }: Props) {
  const { t } = useTranslation('tools');

  const [text, setText] = useState('');
  const [purpose, setPurpose] = useState<Purpose>('general');
  const [styleSample, setStyleSample] = useState('');
  const [voiceOpen, setVoiceOpen] = useState(false);

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const overLimit = text.length > TEXT_MAX;
  const hasLetters = /\p{L}/u.test(text);
  const canSubmit = wordCount > 0 && hasLetters && !overLimit && !isRunning;

  // Advisory only — short drafts still run, they just analyze less reliably.
  const showShortNotice = wordCount > 0 && wordCount < MIN_WORDS;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      text,
      purpose,
      styleSample: styleSample.trim() ? styleSample.trim() : undefined,
    });
  };

  return (
    <div className="space-y-6">
      {/* --- Draft ---------------------------------------------------------- */}
      <div className="space-y-2">
        <Label htmlFor="draft">
          {t('humanizer.draft_label', { defaultValue: 'Your draft' })}
        </Label>
        <Textarea
          id="draft"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('humanizer.draft_placeholder', {
            defaultValue: 'Paste your draft here.',
          })}
          className="min-h-[280px] resize-y font-normal leading-relaxed"
          aria-describedby="draft-meta"
        />

        <div
          id="draft-meta"
          className="flex items-center justify-between text-sm text-muted-foreground"
        >
          <span>
            {t('humanizer.word_count', {
              defaultValue: '{{count}} words',
              count: wordCount,
            })}
          </span>
          {overLimit ? (
            <span className="text-destructive">
              {t('humanizer.over_limit', {
                defaultValue: 'Over the {{max}} character limit.',
                max: TEXT_MAX.toLocaleString(),
              })}
            </span>
          ) : null}
        </div>

        {showShortNotice ? (
          <p className="text-sm text-muted-foreground">
            {t('humanizer.short_notice', {
              defaultValue:
                'Short drafts analyze less reliably. Around 40 words gives clearer results.',
            })}
          </p>
        ) : null}
      </div>

      {/* --- Purpose -------------------------------------------------------- */}
      <div className="space-y-2">
        <Label htmlFor="purpose">
          {t('humanizer.purpose_label', { defaultValue: 'What are you writing?' })}
        </Label>
        <Select value={purpose} onValueChange={(v) => setPurpose(v as Purpose)}>
          <SelectTrigger id="purpose" className="w-full sm:w-[280px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PURPOSE_ORDER.map((p) => (
              <SelectItem key={p} value={p}>
                {t(`humanizer.purpose_${p}`, { defaultValue: PURPOSE_LABELS[p] })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {t('humanizer.purpose_help', {
            defaultValue: 'This sets the formality and the reference writing used.',
          })}
        </p>
      </div>

      {/* --- Voice sample (optional) ---------------------------------------- */}
      <Collapsible open={voiceOpen} onOpenChange={setVoiceOpen}>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className="h-auto px-0 hover:bg-transparent">
            <ChevronDown
              className={`mr-2 h-4 w-4 transition-transform ${voiceOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
            {t('humanizer.voice_toggle', { defaultValue: 'Match my writing voice' })}
          </Button>
        </CollapsibleTrigger>

        <CollapsibleContent className="space-y-2 pt-3">
          <Textarea
            value={styleSample}
            onChange={(e) => setStyleSample(e.target.value)}
            placeholder={t('humanizer.voice_placeholder', {
              defaultValue: 'Paste one to three paragraphs you wrote yourself.',
            })}
            className="min-h-[140px] resize-y"
            maxLength={VOICE_MAX}
          />
          <p className="text-sm text-muted-foreground">
            {t('humanizer.voice_help', {
              defaultValue:
                'Used for rhythm and tone only. None of its content reaches your draft.',
            })}
          </p>
        </CollapsibleContent>
      </Collapsible>

      {/* --- Submit --------------------------------------------------------- */}
      <div className="flex items-center gap-3">
        <Button onClick={handleSubmit} disabled={!canSubmit} size="lg">
          {isRunning ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              {t('humanizer.submit_running', { defaultValue: 'Working' })}
            </>
          ) : (
            t('humanizer.submit', { defaultValue: 'Improve my draft' })
          )}
        </Button>
      </div>

      {/* --- Honest ceiling. Stated once, plainly, always visible. ----------- */}
      <p className="border-t pt-4 text-sm text-muted-foreground">
        {t('humanizer.ceiling_notice', {
          defaultValue:
            'This improves clarity and keeps your facts intact. It is not a way to pass an AI detector, and we do not claim it is.',
        })}
      </p>
    </div>
  );
}
