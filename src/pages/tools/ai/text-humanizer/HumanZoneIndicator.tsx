// HumanZoneIndicator — the make-it-human coach's 2D craft map (Phase 3).
//
// Plots the draft on two writing-craft axes: SURPRISE (x → how unpredictable the wording reads under a
// language model) and RHYTHM (y → how much that surprise varies sentence to sentence). Human writing
// naturally sits up and to the right; AI-flat prose clusters bottom-left. As the student rewrites, the
// dot climbs toward the "human range", which is the whole point — motivation you can watch move.
//
// PRODUCT INVARIANT (same as the rest of Guided Rewrite): this is a CRAFT signal, never a detector
// score. The caption says so out loud. The position is not a prediction that any classifier will call
// the text human — it is a description of how varied and unexpected the writing itself reads.

import { useTranslation } from 'react-i18next';

interface HumanZoneIndicatorProps {
  /** Doc-level mean surprise in [0,1] (x). */
  surprise: number;
  /** Doc-level rhythm/burstiness in [0,1] (y). */
  rhythm: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function HumanZoneIndicator({ surprise, rhythm }: HumanZoneIndicatorProps) {
  const { t } = useTranslation('tools');
  const x = clamp01(surprise);
  const y = clamp01(rhythm);

  return (
    <div className="flex flex-col gap-2" data-testid="hm-guide-zone">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {t('text_humanizer.humanzone_title', { defaultValue: 'Writing texture' })}
      </span>

      <div className="flex gap-1.5">
        {/* Y axis caption, rotated to run alongside the plot. */}
        <span className="flex items-center text-[10px] text-muted-foreground [writing-mode:vertical-rl] rotate-180">
          {t('text_humanizer.rhythm_label', { defaultValue: 'Rhythm' })}
        </span>

        <div className="flex flex-col gap-1">
          <div
            className="relative h-[140px] w-[140px] overflow-hidden rounded-md border border-border bg-muted/40"
            role="img"
            aria-label={t('text_humanizer.humanzone_aria', {
              surprise: Math.round(x * 100),
              rhythm: Math.round(y * 100),
              defaultValue:
                'Writing texture: surprise {surprise} percent, rhythm {rhythm} percent. A craft signal, not a detector score.',
            })}
          >
            {/* The "human range": the top-right region where varied, unexpected writing sits. */}
            <div className="absolute right-0 top-0 h-1/2 w-1/2 rounded-bl-md bg-primary/10" aria-hidden="true">
              <span className="absolute right-1 top-1 text-[9px] font-medium leading-tight text-primary/70">
                {t('text_humanizer.humanzone_zone', { defaultValue: 'human range' })}
              </span>
            </div>
            {/* Center cross-hairs, quiet — just enough to read position against. */}
            <div className="absolute left-1/2 top-0 h-full w-px bg-border/60" aria-hidden="true" />
            <div className="absolute left-0 top-1/2 h-px w-full bg-border/60" aria-hidden="true" />

            {/* The draft's position. transition-all so it glides as sentences are accepted. */}
            <div
              className="absolute h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full bg-primary shadow ring-2 ring-background transition-all duration-500"
              style={{ left: `${x * 100}%`, bottom: `${y * 100}%` }}
              aria-hidden="true"
            />
          </div>

          {/* X axis caption. */}
          <span className="text-center text-[10px] text-muted-foreground">
            {t('text_humanizer.surprise_label', { defaultValue: 'Surprise' })}
          </span>
        </div>
      </div>

      <p className="max-w-[220px] text-[10px] leading-tight text-muted-foreground">
        {t('text_humanizer.humanzone_caption', {
          defaultValue:
            'The more varied and unexpected your wording, the further up and to the right you move. A writing-craft signal — not a prediction about any detector.',
        })}
      </p>
    </div>
  );
}
