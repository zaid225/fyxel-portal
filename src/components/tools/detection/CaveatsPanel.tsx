// CaveatsPanel — ALWAYS rendered. Surfaces the detector's own caveat plus a
// fixed "what this means" note that restates the product rule in plain language:
// this is a probabilistic proxy, never a verdict. Visually de-emphasised (muted
// panel) but never hidden or collapsed.

import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';

export interface CaveatsPanelProps {
  /** The detector's caveat string (rendered verbatim). */
  caveat: string;
}

function CaveatsPanelImpl({ caveat }: CaveatsPanelProps) {
  const { t } = useTranslation('tools');
  return (
    <section
      className="space-y-2 rounded-md border border-border bg-muted/40 p-4"
      aria-labelledby="detector-caveats-heading"
    >
      <div className="flex items-center gap-2">
        <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h3 id="detector-caveats-heading" className="text-sm font-semibold text-foreground">
          {t('detector_v2.caveats_heading', { defaultValue: 'How to read this result' })}
        </h3>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('detector_v2.what_this_means', {
          defaultValue:
            'This is a probabilistic signal, not a verdict. Treat the band and percentages as an estimate — never as proof that a person did or did not write this text.',
        })}
      </p>
      {caveat ? <p className="text-sm text-muted-foreground">{caveat}</p> : null}
    </section>
  );
}

export const CaveatsPanel = memo(CaveatsPanelImpl);
