// BandBadge — neutral confidence-band pill + ternary classification wording.
// NEVER a binary verdict. The band word and classification are both neutral,
// probabilistic phrasings resolved from i18n.

import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import type { DetectorBand, DetectorClass } from './types';

export interface BandBadgeProps {
  band: DetectorBand;
  classification: DetectorClass;
}

// Neutral variants — high band uses `outline` (not `destructive`) so the UI
// never reads as an accusatory red "AI!" flag.
const BAND_VARIANT: Record<DetectorBand, 'default' | 'secondary' | 'outline'> = {
  low: 'secondary',
  medium: 'default',
  high: 'outline',
  inconclusive: 'outline',
};

function BandBadgeImpl({ band, classification }: BandBadgeProps) {
  const { t } = useTranslation('tools');
  const bandLabel = t(`detector_v2.band_${band}`, { defaultValue: band });
  const classLabel = t(`detector_v2.class_${classification}`, { defaultValue: classification });

  return (
    <div className="flex flex-col gap-1.5">
      <Badge variant={BAND_VARIANT[band]} className="w-fit px-3 py-1 text-sm font-medium">
        {bandLabel}
      </Badge>
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{classLabel}</span>
      </p>
    </div>
  );
}

export const BandBadge = memo(BandBadgeImpl);
