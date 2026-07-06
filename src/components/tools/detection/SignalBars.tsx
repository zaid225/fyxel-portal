// SignalBars — renders the stylometric `signals` record as labelled, normalised
// horizontal bars. Each bar carries a human-readable label, the numeric value,
// and a direction annotation (which way reads as more machine-like). Bars are
// intentionally a NEUTRAL fill (not red/green) so a single feature never reads
// as a verdict — direction is conveyed by an icon + text, not alarm color.

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

import { cn } from '@/lib/utils';

type SignalDirection = 'high' | 'low' | 'neutral';
type SignalFormat = 'ratio' | 'number';

interface SignalMeta {
  labelKey: string;
  /** Normalisation window → bar fill fraction. */
  min: number;
  max: number;
  /** Which end of the range reads more machine-like. */
  dir: SignalDirection;
  format: SignalFormat;
}

// Known stylometric features. Ranges are sensible display windows (not hard
// bounds); values are clamped into them for the bar only — the exact number is
// always shown verbatim.
const SIGNAL_META: Record<string, SignalMeta> = {
  meanSentenceLen: { labelKey: 'detector_v2.signal_meanSentenceLen', min: 5, max: 40, dir: 'neutral', format: 'number' },
  sentLenSD: { labelKey: 'detector_v2.signal_sentLenSD', min: 0, max: 15, dir: 'low', format: 'number' },
  sentLenCV: { labelKey: 'detector_v2.signal_sentLenCV', min: 0, max: 1, dir: 'low', format: 'ratio' },
  ttr: { labelKey: 'detector_v2.signal_ttr', min: 0, max: 1, dir: 'low', format: 'ratio' },
  hapaxRatio: { labelKey: 'detector_v2.signal_hapaxRatio', min: 0, max: 1, dir: 'low', format: 'ratio' },
  lexicalDensity: { labelKey: 'detector_v2.signal_lexicalDensity', min: 0, max: 1, dir: 'neutral', format: 'ratio' },
  avgWordLen: { labelKey: 'detector_v2.signal_avgWordLen', min: 3, max: 8, dir: 'neutral', format: 'number' },
  longWordRatio: { labelKey: 'detector_v2.signal_longWordRatio', min: 0, max: 0.5, dir: 'neutral', format: 'ratio' },
  stopwordRatio: { labelKey: 'detector_v2.signal_stopwordRatio', min: 0, max: 0.6, dir: 'neutral', format: 'ratio' },
  fleschReadingEase: { labelKey: 'detector_v2.signal_fleschReadingEase', min: 0, max: 100, dir: 'neutral', format: 'number' },
  fleschKincaidGrade: { labelKey: 'detector_v2.signal_fleschKincaidGrade', min: 0, max: 20, dir: 'neutral', format: 'number' },
  gunningFog: { labelKey: 'detector_v2.signal_gunningFog', min: 0, max: 25, dir: 'neutral', format: 'number' },
  bigramRepetition: { labelKey: 'detector_v2.signal_bigramRepetition', min: 0, max: 0.5, dir: 'high', format: 'ratio' },
  trigramRepetition: { labelKey: 'detector_v2.signal_trigramRepetition', min: 0, max: 0.5, dir: 'high', format: 'ratio' },
  punctuationDensity: { labelKey: 'detector_v2.signal_punctuationDensity', min: 0, max: 0.3, dir: 'neutral', format: 'ratio' },
};

const SIGNAL_ORDER = Object.keys(SIGNAL_META);

function normalize(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  const f = (value - min) / (max - min);
  return Math.max(0, Math.min(1, f));
}

function formatValue(value: number, format: SignalFormat): string {
  if (Number.isNaN(value)) return '—';
  return format === 'ratio' ? `${Math.round(value * 100)}%` : value.toFixed(1);
}

interface SignalBarRowProps {
  signalKey: string;
  value: number;
}

function SignalBarRowImpl({ signalKey, value }: SignalBarRowProps) {
  const { t } = useTranslation('tools');
  const meta = SIGNAL_META[signalKey];

  const label = meta ? t(meta.labelKey, { defaultValue: signalKey }) : signalKey;
  const dir: SignalDirection = meta?.dir ?? 'neutral';
  const format: SignalFormat = meta?.format ?? 'ratio';
  // Unknown keys: assume a [0,1] value and clamp.
  const fillPct = Math.round(normalize(value, meta?.min ?? 0, meta?.max ?? 1) * 100);
  const valueText = formatValue(value, format);

  const dirText = t(`detector_v2.dir_${dir}`, { defaultValue: '' });
  const DirIcon = dir === 'high' ? ArrowUpRight : dir === 'low' ? ArrowDownRight : Minus;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-foreground">{label}</span>
        <span className="tabular-nums text-muted-foreground">{valueText}</span>
      </div>
      <div className="flex items-center gap-2">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
          role="meter"
          aria-valuenow={fillPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
        >
          <div className="h-full rounded-full bg-foreground/40 transition-all" style={{ width: `${fillPct}%` }} />
        </div>
        {dirText ? (
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-0.5 text-xs',
              dir === 'neutral' ? 'text-muted-foreground' : 'text-muted-foreground',
            )}
            title={dirText}
          >
            <DirIcon className="h-3 w-3" aria-hidden="true" />
            <span className="sr-only">{dirText}</span>
          </span>
        ) : null}
      </div>
      {dirText ? <p className="text-xs text-muted-foreground">{dirText}</p> : null}
    </div>
  );
}

const SignalBarRow = memo(SignalBarRowImpl);

export interface SignalBarsProps {
  signals: Record<string, number>;
}

function SignalBarsImpl({ signals }: SignalBarsProps) {
  const { t } = useTranslation('tools');
  const keys = Object.keys(signals);
  if (keys.length === 0) return null;

  // Known signals in a stable, meaningful order; any unknown keys appended.
  const known = SIGNAL_ORDER.filter((k) => k in signals);
  const extra = keys.filter((k) => !(k in SIGNAL_META));
  const orderedKeys = [...known, ...extra];

  return (
    <section className="space-y-3" aria-labelledby="detector-signals-heading">
      <h3 id="detector-signals-heading" className="text-sm font-medium text-muted-foreground">
        {t('detector_v2.signals_heading', { defaultValue: 'Stylometric signals' })}
      </h3>
      <div className="space-y-4">
        {orderedKeys.map((key) => (
          <SignalBarRow key={key} signalKey={key} value={signals[key] ?? 0} />
        ))}
      </div>
    </section>
  );
}

export const SignalBars = memo(SignalBarsImpl);
